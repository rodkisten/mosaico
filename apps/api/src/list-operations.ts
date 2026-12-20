import type { Hono, MiddlewareHandler } from "hono";
import { z } from "zod";
import {
  registerPrismaDispatchFence,
  registerOperationResume,
} from "./list-operation-fence";

type Bindings = {
  DB: D1Database;
  LISTS_API_TOKEN?: string;
};

const id = z.string().regex(/^\d{1,30}$/);
const now = () => Date.now();

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function registerOperationCatalog(
  app: Hono<{ Bindings: Bindings }>,
  authenticate: MiddlewareHandler<{ Bindings: Bindings }>,
) {
  app.post("/operations", authenticate, async (c) => {
    const parsed = z
      .object({
        sourceListId: id,
        targetListId: id,
        userIds: z.array(id).min(1).max(80),
        accountId: id.optional(),
        requestId: z.string().uuid().optional(),
      })
      .safeParse(await c.req.json().catch(() => null));
    if (
      !parsed.success ||
      parsed.data.sourceListId === parsed.data.targetListId
    )
      return c.json({ error: "INVALID_INPUT" }, 400);
    const v = parsed.data;
    const db = c.env.DB;
    const key = v.requestId ?? crypto.randomUUID();
    const payload = JSON.stringify({
      ...v,
      userIds: [...new Set(v.userIds)].sort(),
    });
    const [result] = await db.batch([
      db
        .prepare(
          "INSERT OR IGNORE INTO list_operations(id,payload,status,created_at,account_id) SELECT ?,?,'pending',?,s.owner_id FROM lists s JOIN lists d ON d.owner_id=s.owner_id WHERE s.id=? AND d.id=? AND (? IS NULL OR s.owner_id=?)",
        )
        .bind(
          key,
          payload,
          now(),
          v.sourceListId,
          v.targetListId,
          v.accountId ?? null,
          v.accountId ?? null,
        ),
      db
        .prepare(
          "INSERT OR IGNORE INTO operation_members(operation_id,user_id,updated_at) SELECT o.id,j.value,? FROM list_operations o,json_each(o.payload,'$.userIds') j WHERE o.id=? AND o.payload=?",
        )
        .bind(now(), key, payload),
    ]);
    if (result?.meta.changes)
      return c.json({ id: key, status: "pending" }, 202);
    const existing = await db
      .prepare("SELECT status FROM list_operations WHERE id=? AND payload=?")
      .bind(key, payload)
      .first<{ status: string }>();
    return existing
      ? c.json({ id: key, status: existing.status }, 200)
      : c.json({ error: "LIST_OWNERSHIP_UNCONFIRMED" }, 409);
  });
  app.get("/operations", authenticate, async (c) => {
    const t = now();
    await c.env.DB.prepare(
      "UPDATE list_operations SET status='failed',detail='Lease expired after maximum attempts',lease_token=NULL,lease_until=NULL,updated_at=? WHERE status='running' AND attempts>=5 AND COALESCE(lease_until,0)<=?",
    )
      .bind(t, t)
      .run();
    const after = c.req.query("after");
    const paged = c.req.query("limit") !== undefined || after !== undefined;
    const limit = Math.min(
      100,
      Math.max(1, Math.floor(Number(c.req.query("limit")) || 100)),
    );
    const rows = await c.env.DB.prepare(
      "SELECT id,payload,status,detail,created_at,updated_at,attempts,lease_until,account_id,provider,retry_at,(SELECT MAX(c.until_at) FROM operation_cooldowns c WHERE c.account_id=o.account_id AND c.action IN ('read','add')) AS cooldown_until,(SELECT COUNT(*) FROM operation_members m WHERE m.operation_id=o.id AND m.status='complete') AS completed_count,(SELECT COUNT(*) FROM operation_members m WHERE m.operation_id=o.id AND m.status='failed') AS failed_count FROM list_operations o WHERE (? IS NULL OR id>?) ORDER BY " +
        (paged ? "id" : "created_at DESC,id DESC") +
        " LIMIT ?",
    )
      .bind(after ?? null, after ?? null, limit + 1)
      .all<{ id: string }>();
    const items = rows.results.slice(0, limit);
    return c.json(
      paged
        ? {
            items,
            nextCursor: rows.results.length > limit ? items.at(-1)?.id : null,
          }
        : items,
    );
  });
}

function registerOperationLeases(
  app: Hono<{ Bindings: Bindings }>,
  authenticate: MiddlewareHandler<{ Bindings: Bindings }>,
) {
  app.post("/operations/:id/claim", authenticate, async (c) => {
    const db = c.env.DB;
    const key = c.req.param("id");
    const t = now();
    const lease = crypto.randomUUID();
    const raw = await c.req.text();
    const parsed = z
      .object({
        provider: z.enum(["x3", "prisma"]).default("x3"),
        accountId: id.optional(),
      })
      .safeParse(raw ? parseJson(raw) : {});
    if (
      !parsed.success ||
      (parsed.data.provider === "prisma" && !parsed.data.accountId)
    ) {
      return c.json({ error: "INVALID_INPUT" }, 400);
    }
    const { provider, accountId } = parsed.data;
    const [claimed] = await db.batch([
      db
        .prepare(
          "UPDATE list_operations SET status='running',lease_token=?,lease_until=?,attempts=attempts+1,updated_at=?,provider=?,retry_at=NULL WHERE id=? AND attempts<5 AND account_id IS NOT NULL AND (? IS NULL OR account_id=?) AND COALESCE(retry_at,0)<=? AND NOT EXISTS(SELECT 1 FROM operation_cooldowns c WHERE c.account_id=list_operations.account_id AND c.action IN ('read','add') AND c.until_at>?) AND EXISTS(SELECT 1 FROM lists s JOIN lists d ON d.owner_id=s.owner_id WHERE s.id=json_extract(list_operations.payload,'$.sourceListId') AND d.id=json_extract(list_operations.payload,'$.targetListId') AND s.owner_id=list_operations.account_id) AND (status='pending' OR (status='running' AND COALESCE(lease_until,0)<=?)) RETURNING *",
        )
        .bind(
          lease,
          t + 120000,
          t,
          provider,
          key,
          accountId ?? null,
          accountId ?? null,
          t,
          t,
          t,
        ),
      db
        .prepare(
          "INSERT OR IGNORE INTO operation_members(operation_id,user_id,updated_at) SELECT o.id,j.value,? FROM list_operations o,json_each(o.payload,'$.userIds') j WHERE o.id=? AND o.lease_token=?",
        )
        .bind(t, key, lease),
    ]);
    return claimed?.results[0]
      ? c.json(claimed.results[0])
      : c.json({ error: "NOT_PENDING" }, 409);
  });
  app.post("/operations/:id/heartbeat", authenticate, async (c) => {
    const t = now();
    const lease = c.req.header("X-Operation-Lease") ?? "";
    const result = await c.env.DB.prepare(
      "UPDATE list_operations SET lease_until=?,updated_at=? WHERE id=? AND status='running' AND lease_token=? AND lease_until>?",
    )
      .bind(t + 120000, t, c.req.param("id"), lease, t)
      .run();
    return result.meta.changes
      ? c.json({ leaseUntil: t + 120000 })
      : c.json({ error: "LEASE_LOST" }, 409);
  });
}

function registerOperationMembers(
  app: Hono<{ Bindings: Bindings }>,
  authenticate: MiddlewareHandler<{ Bindings: Bindings }>,
) {
  app.get("/operations/:id/members", authenticate, async (c) => {
    const rows = await c.env.DB.prepare(
      "SELECT user_id,status,detail,updated_at FROM operation_members WHERE operation_id=? ORDER BY user_id",
    )
      .bind(c.req.param("id"))
      .all();
    return c.json(rows.results);
  });
  app.post("/operations/:id/members/:userId", authenticate, async (c) => {
    const parsed = z
      .object({
        status: z.enum(["complete", "failed"]),
        detail: z.string().max(2000).optional(),
      })
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "INVALID_INPUT" }, 400);
    const t = now();
    const result = await c.env.DB.prepare(
      "UPDATE operation_members SET status=?,detail=?,updated_at=? WHERE operation_id=? AND user_id=? AND status!='complete' AND EXISTS(SELECT 1 FROM list_operations WHERE id=? AND status='running' AND lease_token=? AND lease_until>?)",
    )
      .bind(
        parsed.data.status,
        parsed.data.detail ?? null,
        t,
        c.req.param("id"),
        c.req.param("userId"),
        c.req.param("id"),
        c.req.header("X-Operation-Lease") ?? "",
        t,
      )
      .run();
    if (result.meta.changes) {
      return c.json({ accepted: true });
    }

    if (parsed.data.status === "complete") {
      const replay = await c.env.DB.prepare(
        "SELECT 1 FROM operation_members m JOIN list_operations o ON o.id=m.operation_id WHERE m.operation_id=? AND m.user_id=? AND m.status='complete' AND o.status='running' AND o.lease_token=? AND o.lease_until>?",
      )
        .bind(
          c.req.param("id"),
          c.req.param("userId"),
          c.req.header("X-Operation-Lease") ?? "",
          t,
        )
        .first();

      if (replay) {
        return c.json({ accepted: true, replayed: true });
      }
    }

    return c.json({ error: "LEASE_LOST_OR_MEMBER_FINAL" }, 409);
  });
}

function registerOperationControls(
  app: Hono<{ Bindings: Bindings }>,
  authenticate: MiddlewareHandler<{ Bindings: Bindings }>,
) {
  const bodySchema = z.object({ accountId: id.optional() });

  app.post("/operations/:id/resume", authenticate, async (c) => {
    const parsed = bodySchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: "INVALID_INPUT" }, 400);
    const key = c.req.param("id");
    const t = now();
    const accountId = parsed.data.accountId ?? null;
    const result = await c.env.DB.batch([
      c.env.DB
        .prepare(
          "UPDATE list_operations SET status='pending',detail=NULL,retry_at=NULL,lease_token=NULL,lease_until=NULL,updated_at=? WHERE id=? AND status='failed' AND attempts<5 AND (? IS NULL OR account_id=?)",
        )
        .bind(t, key, accountId, accountId),
      c.env.DB
        .prepare(
          "UPDATE operation_members SET status='pending',detail=NULL,updated_at=? WHERE operation_id=? AND status='failed'",
        )
        .bind(t, key),
    ]);
    return result[0]?.meta.changes
      ? c.json({ accepted: true, status: "pending" })
      : c.json({ error: "NOT_RESUMABLE" }, 409);
  });

  app.post("/operations/:id/cancel", authenticate, async (c) => {
    const parsed = bodySchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: "INVALID_INPUT" }, 400);
    const key = c.req.param("id");
    const accountId = parsed.data.accountId ?? null;
    const result = await c.env.DB.prepare(
      "UPDATE list_operations SET status='failed',detail='Canceled by user',retry_at=NULL,lease_token=NULL,lease_until=NULL,updated_at=? WHERE id=? AND status IN ('pending','running') AND (? IS NULL OR account_id=?)",
    )
      .bind(now(), key, accountId, accountId)
      .run();
    return result.meta.changes
      ? c.json({ accepted: true, status: "failed" })
      : c.json({ error: "NOT_CANCELLABLE" }, 409);
  });
}

function registerOperationResult(
  app: Hono<{ Bindings: Bindings }>,
  authenticate: MiddlewareHandler<{ Bindings: Bindings }>,
) {
  app.post("/operations/:id/result", authenticate, async (c) => {
    const parsed = z
      .object({
        status: z.enum(["complete", "failed"]),
        detail: z.string().max(2000).optional(),
        retry: z.boolean().optional(),
        cooldown: z
          .object({
            action: z.enum(["read", "add", "remove"]),
            until: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
          })
          .optional(),
      })
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "INVALID_INPUT" }, 400);
    const t = now();
    const { status, retry, cooldown, detail } = parsed.data;
    if (cooldown && (status !== "failed" || !retry || cooldown.until <= t)) {
      return c.json({ error: "INVALID_COOLDOWN" }, 400);
    }
    const key = c.req.param("id");
    const lease = c.req.header("X-Operation-Lease") ?? "";
    const db = c.env.DB;
    const statements = [];
    if (cooldown) {
      statements.push(
        db
          .prepare(
            "INSERT INTO operation_cooldowns(account_id,action,until_at) SELECT account_id,?,? FROM list_operations WHERE id=? AND status='running' AND lease_token=? AND lease_until>? AND account_id IS NOT NULL ON CONFLICT(account_id,action) DO UPDATE SET until_at=MAX(until_at,excluded.until_at)",
          )
          .bind(cooldown.action, cooldown.until, key, lease, t),
      );
    }
    statements.push(
      db
        .prepare(
          "UPDATE list_operations SET status=CASE WHEN ?=1 THEN 'pending' WHEN ?=1 AND attempts<5 THEN 'pending' ELSE ? END,attempts=CASE WHEN ?=1 THEN MAX(0,attempts-1) ELSE attempts END,retry_at=?,detail=?,updated_at=?,lease_token=NULL,lease_until=NULL WHERE id=? AND status='running' AND lease_token=? AND lease_until>? AND (?!='complete' OR NOT EXISTS(SELECT 1 FROM operation_members WHERE operation_id=? AND status!='complete'))",
        )
        .bind(
          Number(Boolean(cooldown)),
          Number(status === "failed" && retry === true),
          status,
          Number(Boolean(cooldown)),
          cooldown?.until ?? null,
          detail ?? null,
          t,
          key,
          lease,
          t,
          status,
          key,
        ),
    );
    const results = await db.batch(statements);
    return results.at(-1)?.meta.changes
      ? c.json({ accepted: true })
      : c.json({ error: "LEASE_LOST_OR_INCOMPLETE" }, 409);
  });
}

export function registerOperations(
  app: Hono<{ Bindings: Bindings }>,
  authenticate: MiddlewareHandler<{ Bindings: Bindings }>,
) {
  registerOperationCatalog(app, authenticate);
  registerOperationLeases(app, authenticate);
  registerOperationMembers(app, authenticate);
  registerOperationResult(app, authenticate);
  registerOperationControls(app, authenticate);
  registerPrismaDispatchFence(app, authenticate);
  registerOperationResume(app, authenticate);
}
