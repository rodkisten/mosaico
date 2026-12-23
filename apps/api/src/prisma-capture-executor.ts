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

    let sessionId: string | undefined;
    let captureStarted = false;
    let creationStarted = false;
    let creationConfirmed = false;

    let outcome: CaptureOutcome = {
      code: "TRANSPORT_UNAVAILABLE",
    };

    try {
      creationStarted = true;

      // Do not abort creation midway: retain the
      // returned session ID so it can be closed.
      const created = await request("session.create", {});

      const identity = identitySchema.safeParse(created);

      if (!identity.success) {
        throw new Error("INVALID_SESSION");
      }

      sessionId = identity.data.id;
      creationConfirmed = true;

      const owned = ownedSessionSchema.safeParse(created);

      if (!owned.success) {
        throw new Error("INVALID_OWNERSHIP");
      }

      if (signal?.aborted) {
        outcome = { code: "ABORTED" };
      } else {
        const current = await request("session.status", { sessionId }, signal);

        const status = ownedSessionSchema.safeParse(current);

        if (!status.success || status.data.id !== sessionId) {
          throw new Error("INVALID_OWNERSHIP");
        }

        if (signal?.aborted) {
          outcome = { code: "ABORTED" };
        } else {
          captureStarted = true;

          const result = await request(
            "mosaico.capture.run",
            {
              sessionId,
              accountId: input.data.account_id,
              sourceId: input.data.source_id,
            },
            signal,
          );

          const parsed = outcomeSchema.safeParse(result);

          if (!parsed.success) {
            outcome = {
              code: "PERSISTENCE_UNCERTAIN",
            };
          } else if (knownCodes.has(parsed.data.code)) {
            outcome = {
              code: parsed.data.code,
              ...(parsed.data.code === "RATE_LIMITED" &&
              parsed.data.until !== undefined
                ? { until: parsed.data.until }
                : {}),
            };
          } else {
            outcome = {
              code: "PERSISTENCE_UNCERTAIN",
            };
          }
        }
      }
    } catch {
      outcome = {
        code: captureStarted
          ? "PERSISTENCE_UNCERTAIN"
          : signal?.aborted
            ? "ABORTED"
            : "TRANSPORT_UNAVAILABLE",
      };
    } finally {
      try {
        if (sessionId) {
          // Cleanup deliberately ignores the
          // caller's cancelled signal.
          const closed = await request("session.close", { sessionId });

          if (!closeSchema.safeParse(closed).success) {
            throw new Error("CLEANUP_UNCONFIRMED");
          }
        } else if (creationStarted && !creationConfirmed) {
          quarantined = true;
        }
      } catch {
        quarantined = true;
      } finally {
        running = false;
      }
    }

    if (quarantined) {
      return {
        code: "SESSION_CLEANUP_UNCERTAIN",
      };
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
