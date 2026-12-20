import type { Hono, MiddlewareHandler } from "hono";
import { z } from "zod";

type Bindings = {
  DB: D1Database;
  LISTS_API_TOKEN?: string;
};

const id = z.string().regex(/^\d{1,30}$/);
const now = () => Date.now();

export function registerPrismaDispatchFence(
  app: Hono<{ Bindings: Bindings }>,
  authenticate: MiddlewareHandler<{ Bindings: Bindings }>,
) {
  app.post("/operations/:id/authorize-member", authenticate, async (c) => {
    const parsed = z
      .object({
        accountId: id,
        listId: id,
        userId: id,
        action: z.literal("add"),
      })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "INVALID_INPUT" }, 400);
    const { accountId, listId, userId } = parsed.data;
    const t = now();
    const result = await c.env.DB.prepare(
      "SELECT o.lease_until FROM list_operations o JOIN operation_members m ON m.operation_id=o.id JOIN lists s ON s.id=json_extract(o.payload,'$.sourceListId') JOIN lists d ON d.id=json_extract(o.payload,'$.targetListId') WHERE o.id=? AND o.provider='prisma' AND o.status='running' AND o.account_id=? AND o.lease_token=? AND o.lease_until>? AND d.id=? AND s.owner_id=o.account_id AND d.owner_id=o.account_id AND m.user_id=? AND m.status!='complete' AND NOT EXISTS(SELECT 1 FROM operation_cooldowns l WHERE l.account_id=o.account_id AND l.action IN ('read','add') AND l.until_at>?)",
    )
      .bind(
        c.req.param("id"),
        accountId,
        c.req.header("X-Operation-Lease") ?? "",
        t + 5000,
        listId,
        userId,
        t,
      )
      .first<{ lease_until: number }>();
    return result
      ? c.json({ authorized: true, leaseUntil: result.lease_until })
      : c.json({ error: "DISPATCH_NOT_AUTHORIZED" }, 409);
  });
}

export function registerOperationResume(
  app: Hono<{ Bindings: Bindings }>,
  authenticate: MiddlewareHandler<{ Bindings: Bindings }>,
) {
  app.post("/operations/:id/resume", authenticate, async (c) => {
    const result = await c.env.DB.prepare(
      "UPDATE list_operations SET status='pending',attempts=0,detail=NULL,updated_at=? WHERE id=? AND status='failed' AND lease_token IS NULL AND account_id IS NOT NULL AND EXISTS(SELECT 1 FROM lists s JOIN lists d ON d.owner_id=s.owner_id WHERE s.id=json_extract(list_operations.payload,'$.sourceListId') AND d.id=json_extract(list_operations.payload,'$.targetListId') AND s.owner_id=list_operations.account_id)",
    )
      .bind(now(), c.req.param("id"))
      .run();
    return result.meta.changes
      ? c.json({ accepted: true })
      : c.json({ error: "NOT_RESUMABLE" }, 409);
  });
}
