import type { Hono, MiddlewareHandler } from "hono";
import { z } from "zod";
import { registerSmartListLeases } from "./smart-list-leases";

type Bindings = { DB: D1Database; LISTS_API_TOKEN?: string };
const ownerId = z.string().regex(/^\d{1,30}$/);
const ruleSchema = z
  .object({
    id: z.uuid(),
    targetId: ownerId,
    sourceIds: z.array(ownerId).min(1).max(1000),
    enabled: z.boolean(),
    allowRemovals: z.boolean(),
    intervalMs: z.number().int().min(60000).max(604800000),
    nextRunAt: z.number().int().nonnegative(),
  })
  .refine((rule) => !rule.sourceIds.includes(rule.targetId));
const runSchema = z.object({
  id: z.uuid(),
  ruleId: z.uuid(),
  at: z.number().int().nonnegative(),
  status: z.enum([
    "running",
    "added",
    "removed",
    "synced",
    "stale",
    "approval-required",
    "interrupted",
    "failed",
  ]),
  added: z.number().int().nonnegative(),
  removed: z.number().int().nonnegative(),
  error: z.string().max(2000).optional(),
});

export function registerSmartLists(
  app: Hono<{ Bindings: Bindings }>,
  authenticate: MiddlewareHandler<{ Bindings: Bindings }>,
) {
  app.get("/smart-lists/:owner", authenticate, async (c) => {
    const owner = ownerId.safeParse(c.req.param("owner"));
    if (!owner.success) return c.json({ error: "INVALID_OWNER" }, 400);
    const rows = await c.env.DB.prepare(
      "SELECT payload,revision FROM smart_list_rules WHERE owner_id=? AND json_extract(payload,'$.deleted') IS NOT 1 ORDER BY id",
    )
      .bind(owner.data)
      .all<{ payload: string; revision: number }>();
    return c.json(
      rows.results.map((row) => ({
        ...JSON.parse(row.payload),
        revision: row.revision,
      })),
    );
  });

  app.put("/smart-lists/:owner/:id", authenticate, async (c) => {
    const owner = ownerId.safeParse(c.req.param("owner"));
    const parsed = ruleSchema
      .safeExtend({ revision: z.number().int().nonnegative() })
      .safeParse(await c.req.json().catch(() => null));
    if (
      !owner.success ||
      !parsed.success ||
      parsed.data.id !== c.req.param("id")
    )
      return c.json({ error: "INVALID_INPUT" }, 400);
    const { revision, ...rule } = parsed.data;
    const catalog = await c.env.DB.prepare(
      "SELECT payload FROM smart_list_rules WHERE owner_id=? AND id<>? AND json_extract(payload,'$.deleted') IS NOT 1",
    )
      .bind(owner.data, rule.id)
      .all<{ payload: string }>();
    const others = catalog.results.map((row) =>
      ruleSchema.parse(JSON.parse(row.payload)),
    );
    if (
      others.some(
        (item) =>
          item.targetId === rule.targetId ||
          rule.sourceIds.includes(item.targetId) ||
          item.sourceIds.includes(rule.targetId),
      )
    )
      return c.json({ error: "RULE_CONFLICT" }, 409);
    const result = await c.env.DB.prepare(
      "INSERT INTO smart_list_rules(owner_id,id,target_id,payload,revision,updated_at) SELECT ?,?,?,?,1,? WHERE (?=0 OR EXISTS(SELECT 1 FROM smart_list_rules WHERE owner_id=? AND id=?)) AND NOT EXISTS(SELECT 1 FROM smart_list_rules AS other WHERE other.owner_id=? AND other.id<>? AND json_extract(other.payload,'$.deleted') IS NOT 1 AND (other.target_id=? OR other.target_id IN (SELECT value FROM json_each(?)) OR ? IN (SELECT value FROM json_each(other.payload,'$.sourceIds')))) ON CONFLICT(owner_id,id) DO UPDATE SET target_id=excluded.target_id,payload=excluded.payload,revision=smart_list_rules.revision+1,updated_at=excluded.updated_at WHERE smart_list_rules.revision=? AND json_extract(smart_list_rules.payload,'$.deleted') IS NOT 1 RETURNING revision",
    )
      .bind(
        owner.data,
        rule.id,
        rule.targetId,
        JSON.stringify(rule),
        Date.now(),
        revision,
        owner.data,
        rule.id,
        owner.data,
        rule.id,
        rule.targetId,
        JSON.stringify(rule.sourceIds),
        rule.targetId,
        revision,
      )
      .first<{ revision: number }>();
    return result
      ? c.json(result)
      : c.json({ error: "REVISION_CONFLICT" }, 409);
  });

  app.post("/smart-lists/:owner/:id/delete", authenticate, async (c) => {
    const owner = ownerId.safeParse(c.req.param("owner"));
    const id = z.uuid().safeParse(c.req.param("id"));
    const parsed = z
      .object({ revision: z.number().int().positive() })
      .safeParse(await c.req.json().catch(() => null));
    if (!owner.success || !id.success || !parsed.success)
      return c.json({ error: "INVALID_INPUT" }, 400);
    const result = await c.env.DB.prepare(
      "UPDATE smart_list_rules SET payload=json_set(payload,'$.deleted',1),target_id='deleted:'||id,revision=revision+1 WHERE owner_id=? AND id=? AND revision=? AND json_extract(payload,'$.enabled')=0 AND json_extract(payload,'$.deleted') IS NOT 1",
    )
      .bind(owner.data, id.data, parsed.data.revision)
      .run();
    if (result.meta.changes) return c.json({ deleted: true });
    const existing = await c.env.DB.prepare(
      "SELECT 1 FROM smart_list_rules WHERE owner_id=? AND id=? AND json_extract(payload,'$.deleted') IS NOT 1",
    )
      .bind(owner.data, id.data)
      .first();
    return existing
      ? c.json({ error: "REVISION_CONFLICT" }, 409)
      : c.json({ deleted: true });
  });

  registerSmartListHistory(app, authenticate);
  registerSmartListLeases(app, authenticate);
}

function registerSmartListHistory(
  app: Hono<{ Bindings: Bindings }>,
  authenticate: MiddlewareHandler<{ Bindings: Bindings }>,
) {
  app.get("/smart-lists/:owner/runs", authenticate, async (c) => {
    const owner = ownerId.safeParse(c.req.param("owner"));
    if (!owner.success) return c.json({ error: "INVALID_OWNER" }, 400);
    const rows = await c.env.DB.prepare(
      "SELECT payload FROM smart_list_runs WHERE owner_id=? ORDER BY updated_at DESC LIMIT 100",
    )
      .bind(owner.data)
      .all<{ payload: string }>();
    return c.json(rows.results.map((row) => JSON.parse(row.payload)));
  });

  app.put("/smart-lists/:owner/runs/:id", authenticate, async (c) => {
    const owner = ownerId.safeParse(c.req.param("owner"));
    const parsed = runSchema.safeParse(await c.req.json().catch(() => null));
    if (
      !owner.success ||
      !parsed.success ||
      parsed.data.id !== c.req.param("id")
    )
      return c.json({ error: "INVALID_INPUT" }, 400);
    const run = parsed.data;
    await c.env.DB.prepare(
      "INSERT INTO smart_list_runs(owner_id,id,rule_id,payload,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(owner_id,id) DO UPDATE SET payload=excluded.payload,updated_at=excluded.updated_at WHERE smart_list_runs.rule_id=excluded.rule_id AND json_extract(smart_list_runs.payload,'$.status')='running'",
    )
      .bind(owner.data, run.id, run.ruleId, JSON.stringify(run), Date.now())
      .run();
    return c.json({ accepted: true });
  });
}
