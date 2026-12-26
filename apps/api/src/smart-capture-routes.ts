import { captureClaimResponse } from "./capture-capabilities";
import {
  readCaptureRelayMetrics,
  readCaptureRelayCircuit,
} from "./capture-relay-observability";
import type { Hono, MiddlewareHandler } from "hono";
import { z } from "zod";
import { ingestCapturePage } from "./smart-capture-repository";
import { registerUserActivity } from "./user-activity-routes";

type Bindings = { DB: D1Database; LISTS_API_TOKEN?: string };

const accountId = z.string().regex(/^\d{1,30}$/);
const sourceId = z.string().regex(/^(likes|bookmarks|list:\d{1,30})$/);
const destinationId = z.string().regex(/^[A-Za-z0-9_:@./-]{1,160}$/);
const filtersSchema = z
  .object({
    retweets: z.boolean().default(false),
    replies: z.boolean().default(false),
    quotes: z.boolean().default(true),
    media: z.enum(["all", "video", "photo", "mixed"]).default("all"),
    minLikes: z.number().int().min(0).max(1_000_000).default(0),
    minRetweets: z.number().int().min(0).max(1_000_000).default(0),
  })
  .strict();
const sourceSchema = z
  .object({
    kind: z.enum(["likes", "bookmarks", "list"]),
    enabled: z.boolean(),
    intervalSeconds: z.number().int().min(60).max(604_800),
    destinationId,
    filters: filtersSchema,
  })
  .strict();
const pageSchema = z
  .object({
    leaseToken: z.string().uuid(),
    cursor: z.string().max(4096).nullable(),
    tweetIds: z.array(accountId).max(200).optional(),
    tweets: z
      .array(
        z
          .object({
            tweetId: accountId,
            authorId: accountId.optional(),
            classification: z.enum(["eligible", "pending"]).optional(),
          })
          .strict(),
      )
      .max(200)
      .optional(),
  })
  .strict()
  .refine(
    (page) => (page.tweetIds === undefined) !== (page.tweets === undefined),
    { message: "Provide exactly one capture format" },
  );

function validParams(c: { req: { param(name: string): string } }) {
  const account = accountId.safeParse(c.req.param("account"));
  const source = sourceId.safeParse(c.req.param("source"));
  if (!account.success || !source.success) return null;
  return { account: account.data, source: source.data };
}

function registerCaptureDiscovery(
  app: Hono<{ Bindings: Bindings }>,
  authenticate: MiddlewareHandler<{ Bindings: Bindings }>,
): void {
  app.get("/captures/due", authenticate, async (c) => {
    const now = Date.now();
    const limit = Math.min(
      50,
      Math.max(1, Math.floor(Number(c.req.query("limit")) || 20)),
    );
    const rows = await c.env.DB.prepare(
      "SELECT account_id, source_id, kind, list_id, cursor, " +
        "next_run_at FROM capture_sources WHERE enabled = 1 " +
        "AND (next_run_at IS NULL OR next_run_at <= ?) " +
        "AND (lease_until IS NULL OR lease_until <= ?) " +
        "ORDER BY next_run_at ASC LIMIT ?",
    )
      .bind(now, now, limit)
      .all();
    return c.json({ items: rows.results });
  });

  app.get("/captures/:account/sources", authenticate, async (c) => {
    const account = accountId.safeParse(c.req.param("account"));
    if (!account.success) return c.json({ error: "INVALID_ACCOUNT" }, 400);
    const rows = await c.env.DB.prepare(
      "SELECT source_id, kind, list_id, enabled, interval_seconds, " +
        "filters_json, cursor, next_run_at, lease_until, updated_at " +
        "FROM capture_sources WHERE account_id = ? ORDER BY source_id",
    )
      .bind(account.data)
      .all();
    return c.json({ items: rows.results });
  });
}

function registerCaptureConfig(
  app: Hono<{ Bindings: Bindings }>,
  authenticate: MiddlewareHandler<{ Bindings: Bindings }>,
): void {
  app.put("/captures/:account/sources/:source", authenticate, async (c) => {
    const keys = validParams(c);
    const parsed = sourceSchema.safeParse(await c.req.json().catch(() => null));
    if (!keys || !parsed.success) {
      return c.json({ error: "INVALID_CAPTURE_SOURCE" }, 400);
    }
    const { account, source } = keys;
    const config = parsed.data;
    const kind = source.startsWith("list:") ? "list" : source;
    if (kind !== config.kind) {
      return c.json({ error: "SOURCE_KIND_MISMATCH" }, 400);
    }
    const listId = kind === "list" ? source.slice(5) : null;
    if (listId) {
      const list = await c.env.DB.prepare(
        "SELECT owner_id FROM lists WHERE id = ?",
      )
        .bind(listId)
        .first<{ owner_id: string }>();
      if (list?.owner_id !== account) {
        return c.json({ error: "LIST_NOT_OWNED" }, 403);
      }
    }
    // The Studio must resolve the Relay channel ID before enabling a source.
    if (config.enabled && config.destinationId === "default") {
      return c.json({ error: "DESTINATION_NOT_RESOLVED" }, 400);
    }
    const now = Date.now();
    const settings = JSON.stringify({
      destinationId: config.destinationId,
      filters: config.filters,
    });
    await c.env.DB.prepare(
      "INSERT INTO capture_sources (" +
        "account_id, source_id, kind, list_id, enabled, " +
        "interval_seconds, filters_json, next_run_at, updated_at" +
        ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) " +
        "ON CONFLICT(account_id, source_id) DO UPDATE SET " +
        "enabled = excluded.enabled, " +
        "interval_seconds = excluded.interval_seconds, " +
        "filters_json = excluded.filters_json, " +
        "next_run_at = excluded.next_run_at, " +
        "lease_token = NULL, lease_until = NULL, " +
        "updated_at = excluded.updated_at",
    )
      .bind(
        account,
        source,
        kind,
        listId,
        Number(config.enabled),
        config.intervalSeconds,
        settings,
        config.enabled ? now : null,
        now,
      )
      .run();
    return c.json({ accepted: true, sourceId: source });
  });
}

function registerCaptureClaim(
  app: Hono<{ Bindings: Bindings }>,
  authenticate: MiddlewareHandler<{ Bindings: Bindings }>,
): void {
  app.post(
    "/captures/:account/sources/:source/claim",
    authenticate,
    async (c) => {
      const keys = validParams(c);
      if (!keys) return c.json({ error: "INVALID_CAPTURE_SOURCE" }, 400);
      const now = Date.now();
      const token = crypto.randomUUID();
      const lease = await c.env.DB.prepare(
        "UPDATE capture_sources SET lease_token = ?, lease_until = ? " +
          "WHERE account_id = ? AND source_id = ? AND enabled = 1 " +
          "AND (next_run_at IS NULL OR next_run_at <= ?) " +
          "AND (lease_until IS NULL OR lease_until <= ?) " +
          "RETURNING kind, list_id, cursor, filters_json, lease_until",
      )
        .bind(token, now + 120_000, keys.account, keys.source, now, now)
        .first();
      if (!lease) return c.json({ error: "NOT_DUE" }, 409);
      return c.json(await captureClaimResponse(c.env.DB, lease, token));
    },
  );
}

function registerCaptureRelease(
  app: Hono<{ Bindings: Bindings }>,
  authenticate: MiddlewareHandler<{ Bindings: Bindings }>,
): void {
  app.post(
    "/captures/:account/sources/:source/release",
    authenticate,
    async (c) => {
      const keys = validParams(c);
      const body = z
        .object({
          leaseToken: z.string().uuid(),
          reason: z.enum([
            "ABORTED",
            "RATE_LIMITED",
            "TIME_LIMIT",
            "TRANSPORT_UNAVAILABLE",
            "ACCOUNT_UNCONFIRMED",
            "ROUTE_UNCONFIRMED",
            "UPSTREAM_BLOCKED",
            "INVALID_SETTINGS",
            "INVALID_RESPONSE",
            "INVALID_PROVIDER_RESULT",
            "PROVIDER_UNAVAILABLE",
            "CONTRACT_UNAVAILABLE",
            "CONTRACT_DRIFT",
          ]),
          until: z.number().int().positive().safe().optional(),
        })
        .strict()
        .safeParse(await c.req.json().catch(() => null));

      if (!keys || !body.success) {
        return c.json({ error: "INVALID_CAPTURE_RELEASE" }, 400);
      }

      const now = Date.now();
      const delays = {
        ABORTED: 30_000,
        RATE_LIMITED: 900_000,
        TIME_LIMIT: 120_000,
        TRANSPORT_UNAVAILABLE: 60_000,
        ACCOUNT_UNCONFIRMED: 900_000,
        ROUTE_UNCONFIRMED: 900_000,
        UPSTREAM_BLOCKED: 900_000,
        INVALID_SETTINGS: 900_000,
        INVALID_RESPONSE: 120_000,
        INVALID_PROVIDER_RESULT: 120_000,
        PROVIDER_UNAVAILABLE: 120_000,
        CONTRACT_UNAVAILABLE: 900_000,
        CONTRACT_DRIFT: 900_000,
      } as const;

      const nextRunAt = Math.max(
        now + delays[body.data.reason],
        body.data.reason === "RATE_LIMITED" ? (body.data.until ?? 0) : 0,
      );

      const released = await c.env.DB.prepare(
        "UPDATE capture_sources SET " +
          "lease_token = NULL, lease_until = NULL, " +
          "next_run_at = ?, updated_at = ? " +
          "WHERE account_id = ? AND source_id = ? " +
          "AND enabled = 1 AND lease_token = ? " +
          "AND lease_until > ? RETURNING next_run_at",
      )
        .bind(
          nextRunAt,
          now,
          keys.account,
          keys.source,
          body.data.leaseToken,
          now,
        )
        .first();

      if (!released) {
        return c.json({ error: "CAPTURE_LEASE_LOST" }, 409);
      }

      return c.json({
        released: true,
        nextRunAt,
      });
    },
  );
}

function registerCapturePages(
  app: Hono<{ Bindings: Bindings }>,
  authenticate: MiddlewareHandler<{ Bindings: Bindings }>,
): void {
  app.post(
    "/captures/:account/sources/:source/pages",
    authenticate,
    async (c) => {
      const keys = validParams(c);
      const page = pageSchema.safeParse(await c.req.json().catch(() => null));
      if (!keys || !page.success) {
        return c.json({ error: "INVALID_CAPTURE_PAGE" }, 400);
      }
      const config = await c.env.DB.prepare(
        "SELECT interval_seconds, filters_json FROM capture_sources " +
          "WHERE account_id = ? AND source_id = ?",
      )
        .bind(keys.account, keys.source)
        .first<{ interval_seconds: number; filters_json: string }>();
      if (!config) return c.json({ error: "SOURCE_NOT_FOUND" }, 404);
      const settings = z
        .object({ destinationId, filters: filtersSchema })
        .safeParse(JSON.parse(config.filters_json));
      if (!settings.success) {
        return c.json({ error: "INVALID_SOURCE_SETTINGS" }, 409);
      }
      const now = Date.now();
      try {
        const result = await ingestCapturePage(c.env.DB, {
          accountId: keys.account,
          sourceId: keys.source,
          leaseToken: page.data.leaseToken,
          cursor: page.data.cursor,
          tweets: (
            page.data.tweets ??
            (page.data.tweetIds ?? []).map((tweetId) => ({
              tweetId,
            }))
          ).map((tweet) => ({
            ...tweet,
            destinationId: settings.data.destinationId,
          })),
          now,
          nextRunAt: now + config.interval_seconds * 1000,
        });
        return c.json(result);
      } catch (error) {
        if (
          error instanceof Error &&
          error.message.includes("CAPTURE_LEASE_LOST")
        ) {
          return c.json({ error: "CAPTURE_LEASE_LOST" }, 409);
        }
        throw error;
      }
    },
  );
}

function registerCaptureExecutor(
  app: Hono<{ Bindings: Bindings }>,
  authenticate: MiddlewareHandler<{ Bindings: Bindings }>,
): void {
  registerCaptureClaim(app, authenticate);
  registerCaptureRelease(app, authenticate);
  registerCapturePages(app, authenticate);
}

function registerCaptureDeliveries(
  app: Hono<{ Bindings: Bindings }>,
  authenticate: MiddlewareHandler<{ Bindings: Bindings }>,
): void {
  app.get("/captures/:account/deliveries", authenticate, async (c) => {
    const account = accountId.safeParse(c.req.param("account"));
    if (!account.success) return c.json({ error: "INVALID_ACCOUNT" }, 400);
    const limit = Math.min(
      100,
      Math.max(1, Math.floor(Number(c.req.query("limit")) || 30)),
    );
    const rows = await c.env.DB.prepare(
      "SELECT tweet_id, destination_id, state, attempts, " +
        "next_attempt_at, updated_at FROM capture_delivery_outbox " +
        "WHERE account_id = ? ORDER BY updated_at DESC LIMIT ?",
    )
      .bind(account.data, limit)
      .all();
    return c.json({ items: rows.results });
  });
}

function registerCaptureDiagnostics(
  app: Hono<{ Bindings: Bindings }>,
  authenticate: MiddlewareHandler<{ Bindings: Bindings }>,
): void {
  app.get("/captures/:account/diagnostics", authenticate, async (c) => {
    c.header("Cache-Control", "no-store");

    const account = accountId.safeParse(c.req.param("account"));

    if (!account.success) {
      return c.json({ error: "INVALID_ACCOUNT" }, 400);
    }

    const now = Date.now();

    const [queue, circuit] = await Promise.all([
      readCaptureRelayMetrics(c.env.DB, account.data, now),
      readCaptureRelayCircuit(c.env.DB, now),
    ]);

    return c.json({
      observedAt: now,
      accountId: account.data,
      queue,
      circuit: {
        scope: "environment",
        ...circuit,
      },
    });
  });
}

export function registerSmartCapture(
  app: Hono<{ Bindings: Bindings }>,
  authenticate: MiddlewareHandler<{ Bindings: Bindings }>,
): void {
  registerCaptureDiscovery(app, authenticate);
  registerCaptureConfig(app, authenticate);
  registerCaptureExecutor(app, authenticate);
  registerCaptureDeliveries(app, authenticate);
  registerCaptureDiagnostics(app, authenticate);
  registerUserActivity(app, authenticate);
}
