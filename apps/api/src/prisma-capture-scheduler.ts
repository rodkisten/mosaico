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

export function createCaptureScheduler(dependencies: SchedulerDependencies) {
  const now = dependencies.now ?? Date.now;

  const accounts = new Map<string, number>();
  const sources = new Map<string, number>();

  let running = false;

  function prune(map: Map<string, number>) {
    const time = now();

    for (const [key, until] of map) {
      if (until <= time) {
        map.delete(key);
      }
    }
  }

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

  function defer(source: CaptureSource, outcome: CaptureOutcome) {
    const time = now();

    if (Object.hasOwn(accountCooldowns, outcome.code)) {
      const delay = accountCooldowns[outcome.code];

      const upstreamUntil =
        outcome.code === "RATE_LIMITED" &&
        typeof outcome.until === "number" &&
        Number.isSafeInteger(outcome.until) &&
        outcome.until > time
          ? outcome.until
          : 0;

      accounts.set(
        source.account_id,
        Math.max(
          time + delay,
          upstreamUntil,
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

  async function tick(signal?: AbortSignal) {
    if (running) {
      return { code: "BUSY", executed: 0 };
    }

    if (signal?.aborted) {
      return { code: "ABORTED", executed: 0 };
    }

    running = true;

    try {
      prune(accounts);
      prune(sources);

      const pending = await dependencies.discover(signal);

      if (signal?.aborted) {
        return { code: "ABORTED", executed: 0 };
      }

      if (
        !Array.isArray(pending) ||
        pending.length > 50 ||
        !pending.every(validSource)
      ) {
        return {
          code: "INVALID_DISCOVERY",
          executed: 0,
        };
      }

      const keys = new Set(pending.map(sourceKey));

      if (keys.size !== pending.length) {
        return {
          code: "INVALID_DISCOVERY",
          executed: 0,
        };
      }

      const selected = pending.find(
        (source) =>
          !accounts.has(source.account_id) && !sources.has(sourceKey(source)),
      );

      if (!selected) {
        return {
          code: pending.length ? "COOLDOWN" : "IDLE",
          executed: 0,
        };
      }

      if (signal?.aborted) {
        return { code: "ABORTED", executed: 0 };
      }

      let outcome: CaptureOutcome;

      try {
        outcome = await dependencies.execute(selected, signal);

        if (typeof outcome?.code !== "string") {
          outcome = {
            code: "TRANSPORT_UNAVAILABLE",
          };
        }
      } catch {
        outcome = {
          code: signal?.aborted ? "ABORTED" : "TRANSPORT_UNAVAILABLE",
        };
      }

      defer(selected, outcome);

      const known =
        Object.hasOwn(accountCooldowns, outcome.code) ||
        Object.hasOwn(sourceCooldowns, outcome.code);

      return {
        code: known ? outcome.code : "CAPTURE_FAILED",
        executed: 1,
      };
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
      prune(accounts);
      prune(sources);

      return {
        running,
        coolingAccounts: accounts.size,
        coolingSources: sources.size,
      };
    },
  };
}
