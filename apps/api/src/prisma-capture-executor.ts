import { z } from "zod";

import type { DomainRequest } from "./prisma-domain-transport.ts";

import type {
  CaptureOutcome,
  CaptureSource,
} from "./prisma-capture-scheduler.ts";

const sessionIdSchema = z.uuid();

const ownedSessionSchema = z.object({
  id: sessionIdSchema,
  state: z.literal("idle"),
  mode: z.literal("automation"),
  ownership: z.literal("automation"),
  busy: z.literal(false),
  closing: z.literal(false),
});

const identitySchema = z.object({
  id: sessionIdSchema,
});

const sourceSchema = z.object({
  account_id: z.string().regex(/^\d{1,30}$/),
  source_id: z.string().regex(/^(likes|bookmarks|list:\d{1,30})$/),
});

const closeSchema = z.object({
  closed: z.literal(true),
});

const outcomeSchema = z.object({
  code: z.string().min(1).max(64),
  until: z.number().int().positive().optional(),
});

const knownCodes = new Set([
  "OK",
  "NOT_DUE",
  "CAPTURE_BUSY",
  "ABORTED",
  "LEASE_LOST",
  "RATE_LIMITED",
  "UPSTREAM_BLOCKED",
  "ACCOUNT_UNCONFIRMED",
  "ACCOUNT_MISMATCH",
  "AUTHORIZATION_FAILED",
  "FORBIDDEN",
  "ROUTE_UNCONFIRMED",
  "ORIGIN_MISMATCH",
  "TIME_LIMIT",
  "TRANSPORT_UNAVAILABLE",
  "PERSISTENCE_UNCERTAIN",
  "CONTRACT_UNAVAILABLE",
  "CONTRACT_DRIFT",
  "PROVIDER_UNAVAILABLE",
  "INVALID_SETTINGS",
  "INVALID_RESPONSE",
  "INVALID_PROVIDER_RESULT",
]);

type ExecutionState = {
  sessionId?: string;
  captureStarted: boolean;
};

function normalizeOutcome(result: unknown): CaptureOutcome {
  const parsed = outcomeSchema.safeParse(result);

  if (!parsed.success || !knownCodes.has(parsed.data.code)) {
    return { code: "PERSISTENCE_UNCERTAIN" };
  }

  const { code, until } = parsed.data;

  if (code === "RATE_LIMITED" && until !== undefined) {
    return { code, until };
  }

  return { code };
}

async function captureOwnedSession(
  request: DomainRequest,
  source: CaptureSource,
  state: ExecutionState,
  signal?: AbortSignal,
): Promise<CaptureOutcome> {
  // Creation deliberately ignores cancellation:
  // the returned identity is required for cleanup.
  const created = await request("session.create", {});

  const identity = identitySchema.safeParse(created);

  if (!identity.success) {
    throw new Error("INVALID_SESSION");
  }

  const sessionId = identity.data.id;

  state.sessionId = sessionId;

  const owned = ownedSessionSchema.safeParse(created);

  if (!owned.success) {
    throw new Error("INVALID_OWNERSHIP");
  }

  if (signal?.aborted) {
    return { code: "ABORTED" };
  }

  const current = await request("session.status", { sessionId }, signal);

  const status = ownedSessionSchema.safeParse(current);

  if (!status.success || status.data.id !== sessionId) {
    throw new Error("INVALID_OWNERSHIP");
  }

  if (signal?.aborted) {
    return { code: "ABORTED" };
  }

  state.captureStarted = true;

  const result = await request(
    "mosaico.capture.run",
    {
      sessionId,
      accountId: source.account_id,
      sourceId: source.source_id,
    },
    signal,
  );

  return normalizeOutcome(result);
}

function executionFailure(
  state: ExecutionState,
  signal?: AbortSignal,
): CaptureOutcome {
  if (state.captureStarted) {
    return { code: "PERSISTENCE_UNCERTAIN" };
  }

  return {
    code: signal?.aborted ? "ABORTED" : "TRANSPORT_UNAVAILABLE",
  };
}

async function confirmCleanup(
  request: DomainRequest,
  state: ExecutionState,
): Promise<boolean> {
  if (!state.sessionId) {
    // Creation was attempted but its identity is unknown.
    return false;
  }

  try {
    // Cleanup must not inherit the cancelled caller signal.
    const closed = await request("session.close", {
      sessionId: state.sessionId,
    });

    return closeSchema.safeParse(closed).success;
  } catch {
    return false;
  }
}

export function createOwnedCaptureExecutor(request: DomainRequest) {
  let running = false;
  let quarantined = false;

  async function execute(
    source: CaptureSource,
    signal?: AbortSignal,
  ): Promise<CaptureOutcome> {
    if (quarantined) {
      return { code: "SESSION_CLEANUP_UNCERTAIN" };
    }

    if (running) {
      return { code: "CAPTURE_BUSY" };
    }

    if (signal?.aborted) {
      return { code: "ABORTED" };
    }

    const input = sourceSchema.safeParse(source);

    if (!input.success) {
      return { code: "INVALID_SOURCE" };
    }

    running = true;

    const state: ExecutionState = {
      captureStarted: false,
    };

    let outcome: CaptureOutcome;

    try {
      outcome = await captureOwnedSession(request, input.data, state, signal);
    } catch {
      outcome = executionFailure(state, signal);
    } finally {
      try {
        quarantined = !(await confirmCleanup(request, state));
      } finally {
        running = false;
      }
    }

    if (quarantined) {
      return { code: "SESSION_CLEANUP_UNCERTAIN" };
    }

    return outcome;
  }

  return {
    execute,

    status() {
      return {
        running,
        quarantined,
      };
    },
  };
}
