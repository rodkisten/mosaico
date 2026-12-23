import { mkdir, open, readFile, rename, unlink, lstat } from "node:fs/promises";

import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";

import type {
  CaptureOutcome,
  CaptureSource,
} from "./prisma-capture-scheduler.ts";

const numericId = z.string().regex(/^\d{1,30}$/);

const timestamp = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);

const sourceSchema = z.object({
  account_id: numericId,
  source_id: z.string().regex(/^(likes|bookmarks|list:\d{1,30})$/),
});

const stateSchema = z
  .object({
    version: z.literal(1),

    active: z
      .object({
        id: z.uuid(),
        source: sourceSchema,
        startedAt: timestamp,
      })
      .nullable(),

    quarantined: z.boolean(),

    accounts: z.record(numericId, timestamp),
  })
  .strict();

type State = z.infer<typeof stateSchema>;

type Dependencies = {
  directory: string;

  execute: (
    source: CaptureSource,
    signal?: AbortSignal,
  ) => Promise<CaptureOutcome>;

  now?: () => number;
};

const accountDelays: Record<string, number> = {
  RATE_LIMITED: 900_000,
  UPSTREAM_BLOCKED: 900_000,
  ACCOUNT_UNCONFIRMED: 900_000,
  ACCOUNT_MISMATCH: 900_000,
  AUTHORIZATION_FAILED: 900_000,
  FORBIDDEN: 900_000,
  TRANSPORT_UNAVAILABLE: 60_000,
  PERSISTENCE_UNCERTAIN: 120_000,
};

const maxStateBytes = 1024 * 1024;

function initialState(): State {
  return {
    version: 1,
    active: null,
    quarantined: false,
    accounts: {},
  };
}

async function createStateStorage(directory: string) {
  if (!directory.startsWith("/")) {
    throw new Error("INVALID_STATE_DIRECTORY");
  }

  await mkdir(directory, {
    recursive: true,
    mode: 0o700,
  });

  const directoryInfo = await lstat(directory);

  if (
    !directoryInfo.isDirectory() ||
    (directoryInfo.mode & 0o077) !== 0 ||
    (process.getuid && directoryInfo.uid !== process.getuid())
  ) {
    throw new Error("UNSAFE_STATE_DIRECTORY");
  }

  const path = join(directory, "capture-state.json");

  async function save(value: State) {
    const validated = stateSchema.parse(value);

    const content = JSON.stringify(validated) + "\n";

    if (Buffer.byteLength(content) > maxStateBytes) {
      throw new Error("STATE_TOO_LARGE");
    }

    const temporary = join(directory, ".capture-state-" + randomUUID());

    try {
      const file = await open(temporary, "wx", 0o600);

      try {
        await file.writeFile(content, "utf8");
        await file.sync();
      } finally {
        await file.close();
      }

      await rename(temporary, path);

      const parent = await open(directory, "r");

      try {
        await parent.sync();
      } finally {
        await parent.close();
      }
    } finally {
      await unlink(temporary).catch(() => {});
    }
  }

  async function load(): Promise<State> {
    let info;

    try {
      info = await lstat(path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return initialState();
      }

      throw error;
    }

    if (
      !info.isFile() ||
      info.size > maxStateBytes ||
      (info.mode & 0o077) !== 0 ||
      (process.getuid && info.uid !== process.getuid())
    ) {
      throw new Error("UNSAFE_STATE_FILE");
    }

    return stateSchema.parse(JSON.parse(await readFile(path, "utf8")));
  }

  return { save, load };
}

type StateStorage = Awaited<ReturnType<typeof createStateStorage>>;

function pruneAccounts(state: State, time: number) {
  for (const [account, until] of Object.entries(state.accounts)) {
    if (until <= time) {
      delete state.accounts[account];
    }
  }
}

function upstreamReset(result: CaptureOutcome, time: number) {
  return result.code === "RATE_LIMITED" &&
    typeof result.until === "number" &&
    Number.isSafeInteger(result.until) &&
    result.until > time
    ? result.until
    : 0;
}

function applyAccountCooldown(
  state: State,
  source: CaptureSource,
  result: CaptureOutcome,
  now: () => number,
) {
  if (!Object.hasOwn(accountDelays, result.code)) {
    return;
  }

  const time = now();
  const account = source.account_id;

  state.accounts[account] = Math.max(
    state.accounts[account] ?? 0,
    time + accountDelays[result.code],
    upstreamReset(result, time),
  );
}

function uncertain(): CaptureOutcome {
  return { code: "SESSION_CLEANUP_UNCERTAIN" };
}

function isUncertain(result: CaptureOutcome) {
  return (
    typeof result?.code !== "string" ||
    result.code === "SESSION_CLEANUP_UNCERTAIN"
  );
}

async function quarantine(
  state: State,
  storage: StateStorage,
): Promise<CaptureOutcome> {
  state.quarantined = true;

  await storage.save(state);

  return uncertain();
}

async function invokeCapture(
  dependencies: Dependencies,
  source: CaptureSource,
  signal?: AbortSignal,
): Promise<CaptureOutcome> {
  try {
    return signal?.aborted
      ? { code: "ABORTED" }
      : await dependencies.execute(source, signal);
  } catch {
    return uncertain();
  }
}

async function executeDurably(
  dependencies: Dependencies,
  storage: StateStorage,
  state: State,
  source: CaptureSource,
  now: () => number,
  signal?: AbortSignal,
): Promise<CaptureOutcome> {
  pruneAccounts(state, now());

  state.active = {
    id: randomUUID(),
    source,
    startedAt: now(),
  };

  // Persist intent before any remote operation.
  await storage.save(state);

  const result = await invokeCapture(dependencies, source, signal);

  if (isUncertain(result)) {
    return quarantine(state, storage);
  }

  applyAccountCooldown(state, source, result, now);

  state.active = null;

  await storage.save(state);

  return result;
}

export async function createPersistentCaptureGuard(dependencies: Dependencies) {
  const now = dependencies.now ?? Date.now;
  const storage = await createStateStorage(dependencies.directory);

  const state = await storage.load();

  let running = false;
  let storageFailed = false;

  if (state.active) {
    state.quarantined = true;
    await storage.save(state);
  }

  function unsafe() {
    return Boolean(state.quarantined || storageFailed || state.active);
  }

  function blocked(source: CaptureSource) {
    return unsafe() || (state.accounts[source.account_id] ?? 0) > now();
  }

  async function execute(
    source: CaptureSource,
    signal?: AbortSignal,
  ): Promise<CaptureOutcome> {
    if (running) {
      return { code: "CAPTURE_BUSY" };
    }

    if (unsafe()) {
      return uncertain();
    }

    if (signal?.aborted) {
      return { code: "ABORTED" };
    }

    const parsed = sourceSchema.safeParse(source);

    if (!parsed.success) {
      return { code: "INVALID_SOURCE" };
    }

    if (blocked(parsed.data)) {
      return { code: "NOT_DUE" };
    }

    running = true;

    try {
      return await executeDurably(
        dependencies,
        storage,
        state,
        parsed.data,
        now,
        signal,
      );
    } catch {
      storageFailed = true;
      state.quarantined = true;

      return uncertain();
    } finally {
      running = false;
    }
  }

  return {
    execute,

    filter(sources: CaptureSource[]) {
      return sources.filter((source) => !blocked(source));
    },

    status() {
      pruneAccounts(state, now());

      return {
        running,
        quarantined: state.quarantined || storageFailed,
        interrupted: state.active !== null,
        coolingAccounts: Object.keys(state.accounts).length,
      };
    },
  };
}

type RecoveryDependencies = {
  directory: string;

  reconcile: (source: CaptureSource) => Promise<{
    daemonIdle: boolean;
    environmentVerified: boolean;
    sourceVerified: boolean;
    leaseUntil: number | null;
  }>;

  now?: () => number;
};

const recoveryDelayMs = 900_000;

const recoveryEvidenceSchema = z.object({
  daemonIdle: z.literal(true),
  environmentVerified: z.literal(true),
  sourceVerified: z.literal(true),
  leaseUntil: timestamp.nullable(),
});

async function verifyRecoveryEvidence(
  reconcile: RecoveryDependencies["reconcile"],
  source: CaptureSource,
  now: () => number,
  time: number,
) {
  let evidence: unknown;

  try {
    evidence = await reconcile(source);
  } catch {
    return {
      code: "RECOVERY_UNAVAILABLE",
      changed: false,
    };
  }

  const parsed = recoveryEvidenceSchema.safeParse(evidence);

  if (!parsed.success) {
    return {
      code: "RECOVERY_UNCONFIRMED",
      changed: false,
    };
  }

  const verifiedAt = now();

  if (
    !Number.isSafeInteger(verifiedAt) ||
    verifiedAt < time ||
    verifiedAt > Number.MAX_SAFE_INTEGER - recoveryDelayMs
  ) {
    return {
      code: "RECOVERY_CLOCK_UNCERTAIN",
      changed: false,
    };
  }

  if (parsed.data.leaseUntil !== null && parsed.data.leaseUntil > verifiedAt) {
    return {
      code: "RECOVERY_LEASE_ACTIVE",
      changed: false,
    };
  }

  return {
    verifiedAt,
  };
}

export async function recoverPersistentCapture(
  dependencies: RecoveryDependencies,
  mode: "inspect" | "apply",
) {
  if (mode !== "inspect" && mode !== "apply") {
    throw new Error("INVALID_RECOVERY_MODE");
  }

  const now = dependencies.now ?? Date.now;

  const storage = await createStateStorage(dependencies.directory);

  const state = await storage.load();

  if (!state.active && !state.quarantined) {
    return {
      code: "RECOVERY_NOT_REQUIRED",
      changed: false,
    };
  }

  // An unexplained quarantine cannot be reconciled
  // against a specific account and source.
  if (!state.active) {
    return {
      code: "RECOVERY_CONTEXT_MISSING",
      changed: false,
    };
  }

  const active = state.active;
  const time = now();

  if (!Number.isSafeInteger(time) || time < active.startedAt) {
    return {
      code: "RECOVERY_CLOCK_UNCERTAIN",
      changed: false,
    };
  }

  // Allow the original capture and its lease to settle.
  if (time - active.startedAt < 180_000) {
    return {
      code: "RECOVERY_SETTLING",
      changed: false,
    };
  }

  const evidence = await verifyRecoveryEvidence(
    (source) => dependencies.reconcile(source),
    active.source,
    now,
    time,
  );

  if (!("verifiedAt" in evidence) || evidence.verifiedAt === undefined) {
    return evidence;
  }

  const verifiedAt = evidence.verifiedAt;

  // Refuse to overwrite a changed persistent state.
  const current = await storage.load();

  if (JSON.stringify(current) !== JSON.stringify(state)) {
    return {
      code: "RECOVERY_STATE_CHANGED",
      changed: false,
    };
  }

  const account = active.source.account_id;

  const cooldownUntil = Math.max(
    state.accounts[account] ?? 0,
    verifiedAt + recoveryDelayMs,
  );

  if (mode === "inspect") {
    return {
      code: "RECOVERY_READY",
      changed: false,
      cooldownUntil,
    };
  }

  // Preserve all existing account cooldowns.
  const recovered: State = {
    ...state,
    active: null,
    quarantined: false,
    accounts: {
      ...state.accounts,
      [account]: cooldownUntil,
    },
  };

  await storage.save(recovered);

  return {
    code: "RECOVERY_APPLIED",
    changed: true,
    cooldownUntil,
  };
}
