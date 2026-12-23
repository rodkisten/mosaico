export type CaptureSource = {
  account_id: string;
  source_id: string;
};

export type CaptureOutcome = {
  code: string;
  until?: number;
};

export type SchedulerDependencies = {
  discover: (signal?: AbortSignal) => Promise<CaptureSource[]>;

  execute: (
    source: CaptureSource,
    signal?: AbortSignal,
  ) => Promise<CaptureOutcome>;

  now?: () => number;
};

const numericId = /^\d{1,30}$/;
const sourceId = /^(likes|bookmarks|list:\d{1,30})$/;

const accountCooldowns: Record<string, number> = {
  RATE_LIMITED: 900_000,
  UPSTREAM_BLOCKED: 900_000,
  ACCOUNT_UNCONFIRMED: 900_000,
  ACCOUNT_MISMATCH: 900_000,
  AUTHORIZATION_FAILED: 900_000,
  FORBIDDEN: 900_000,
  TRANSPORT_UNAVAILABLE: 60_000,
  PERSISTENCE_UNCERTAIN: 120_000,
};

const sourceCooldowns: Record<string, number> = {
  OK: 30_000,
  NOT_DUE: 30_000,
  CAPTURE_BUSY: 30_000,
  LEASE_LOST: 120_000,
  ROUTE_UNCONFIRMED: 900_000,
  TIME_LIMIT: 120_000,
  ABORTED: 30_000,
};

function validSource(source: CaptureSource) {
  return (
    typeof source?.account_id === "string" &&
    numericId.test(source.account_id) &&
    typeof source.source_id === "string" &&
    sourceId.test(source.source_id)
  );
}

function sourceKey(source: CaptureSource) {
  return source.account_id + ":" + source.source_id;
}

function validDiscovery(pending: CaptureSource[]) {
  if (
    !Array.isArray(pending) ||
    pending.length > 50 ||
    !pending.every(validSource)
  ) {
    return false;
  }

  return new Set(pending.map(sourceKey)).size === pending.length;
}

function prune(map: Map<string, number>, time: number) {
  for (const [key, until] of map) {
    if (until <= time) {
      map.delete(key);
    }
  }
}

function upstreamReset(outcome: CaptureOutcome, time: number) {
  return outcome.code === "RATE_LIMITED" &&
    typeof outcome.until === "number" &&
    Number.isSafeInteger(outcome.until) &&
    outcome.until > time
    ? outcome.until
    : 0;
}

function createCooldowns(now: () => number) {
  const accounts = new Map<string, number>();
  const sources = new Map<string, number>();

  function refresh() {
    prune(accounts, now());
    prune(sources, now());
  }

  function defer(source: CaptureSource, outcome: CaptureOutcome) {
    const time = now();

    if (Object.hasOwn(accountCooldowns, outcome.code)) {
      accounts.set(
        source.account_id,
        Math.max(
          time + accountCooldowns[outcome.code],
          upstreamReset(outcome, time),
          accounts.get(source.account_id) ?? 0,
        ),
      );

      return;
    }

    const delay = Object.hasOwn(sourceCooldowns, outcome.code)
      ? sourceCooldowns[outcome.code]
      : 120_000;

    sources.set(sourceKey(source), time + delay);
  }

  function eligible(source: CaptureSource) {
    return !accounts.has(source.account_id) && !sources.has(sourceKey(source));
  }

  function status() {
    return {
      coolingAccounts: accounts.size,
      coolingSources: sources.size,
    };
  }

  return {
    refresh,
    defer,
    eligible,
    status,
  };
}

async function executeSafely(
  dependencies: SchedulerDependencies,
  source: CaptureSource,
  signal?: AbortSignal,
): Promise<CaptureOutcome> {
  try {
    const outcome = await dependencies.execute(source, signal);

    if (typeof outcome?.code !== "string") {
      return { code: "TRANSPORT_UNAVAILABLE" };
    }

    return outcome;
  } catch {
    return {
      code: signal?.aborted ? "ABORTED" : "TRANSPORT_UNAVAILABLE",
    };
  }
}

function publicOutcome(outcome: CaptureOutcome) {
  const known =
    Object.hasOwn(accountCooldowns, outcome.code) ||
    Object.hasOwn(sourceCooldowns, outcome.code);

  return {
    code: known ? outcome.code : "CAPTURE_FAILED",
    executed: 1,
  };
}

export function createCaptureScheduler(dependencies: SchedulerDependencies) {
  const now = dependencies.now ?? Date.now;
  const cooldowns = createCooldowns(now);

  let running = false;

  async function tick(signal?: AbortSignal) {
    if (running) {
      return { code: "BUSY", executed: 0 };
    }

    if (signal?.aborted) {
      return { code: "ABORTED", executed: 0 };
    }

    running = true;

    try {
      cooldowns.refresh();

      const pending = await dependencies.discover(signal);

      if (signal?.aborted) {
        return { code: "ABORTED", executed: 0 };
      }

      if (!validDiscovery(pending)) {
        return {
          code: "INVALID_DISCOVERY",
          executed: 0,
        };
      }

      const selected = pending.find(cooldowns.eligible);

      if (!selected) {
        return {
          code: pending.length ? "COOLDOWN" : "IDLE",
          executed: 0,
        };
      }

      if (signal?.aborted) {
        return { code: "ABORTED", executed: 0 };
      }

      const outcome = await executeSafely(dependencies, selected, signal);

      cooldowns.defer(selected, outcome);

      return publicOutcome(outcome);
    } catch {
      return {
        code: signal?.aborted ? "ABORTED" : "DISCOVERY_UNAVAILABLE",
        executed: 0,
      };
    } finally {
      running = false;
    }
  }

  return {
    tick,

    status() {
      cooldowns.refresh();

      return {
        running,
        ...cooldowns.status(),
      };
    },
  };
}
