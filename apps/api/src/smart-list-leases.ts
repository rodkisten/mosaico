import type { Hono, MiddlewareHandler } from "hono";
import { z } from "zod";

type Bindings = { DB: D1Database; LISTS_API_TOKEN?: string };
const ownerId = z.string().regex(/^\d{1,30}$/);
const ttl = 120_000;

export function registerSmartListLeases(
  app: Hono<{ Bindings: Bindings }>,
  authenticate: MiddlewareHandler<{ Bindings: Bindings }>,
) {
  app.post("/smart-lists/:owner/lease/claim", authenticate, async (c) => {
    const owner = ownerId.safeParse(c.req.param("owner"));
    if (!owner.success) return c.json({ error: "INVALID_OWNER" }, 400);
    const token = crypto.randomUUID();
    const now = Date.now();
    const expiresAt = now + ttl;
    const lease = await c.env.DB.prepare(
      "INSERT INTO smart_list_leases(owner_id,token,expires_at) VALUES(?,?,?) ON CONFLICT(owner_id) DO UPDATE SET token=excluded.token,expires_at=excluded.expires_at WHERE smart_list_leases.expires_at<=? RETURNING token",
    )
      .bind(owner.data, token, expiresAt, now)
      .first();
    return lease
      ? c.json({ token, expiresAt, ttl })
      : c.json({ error: "LEASE_BUSY" }, 409);
  });

  app.post("/smart-lists/:owner/lease/heartbeat", authenticate, async (c) => {
    const owner = ownerId.safeParse(c.req.param("owner"));
    const token = z.uuid().safeParse(c.req.header("X-Operation-Lease"));
    if (!owner.success || !token.success)
      return c.json({ error: "INVALID_INPUT" }, 400);
    const now = Date.now();
    const expiresAt = now + ttl;
    const result = await c.env.DB.prepare(
      "UPDATE smart_list_leases SET expires_at=? WHERE owner_id=? AND token=? AND expires_at>?",
    )
      .bind(expiresAt, owner.data, token.data, now)
      .run();
    return result.meta.changes
      ? c.json({ expiresAt, ttl })
      : c.json({ error: "LEASE_LOST" }, 409);
  });

  app.post("/smart-lists/:owner/lease/release", authenticate, async (c) => {
    const owner = ownerId.safeParse(c.req.param("owner"));
    const token = z.uuid().safeParse(c.req.header("X-Operation-Lease"));
    if (!owner.success || !token.success)
      return c.json({ error: "INVALID_INPUT" }, 400);
    await c.env.DB.prepare(
      "DELETE FROM smart_list_leases WHERE owner_id=? AND token=?",
    )
      .bind(owner.data, token.data)
      .run();
    return c.json({ released: true });
  });
}
