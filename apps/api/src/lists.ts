import { registerSmartLists } from "./smart-lists";
import {
  resolveCaptureDestination,
  type CaptureDestinationBindings,
} from "./capture-destination";
import { registerSmartCapture } from "./smart-capture-routes";
import { registerOperations } from "./list-operations";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";

type Bindings = CaptureDestinationBindings & {
  DB: D1Database;
  LISTS_API_TOKEN?: string;
};
const lists = new Hono<{ Bindings: Bindings }>();
const id = z.string().regex(/^\d{1,30}$/);
const metadata = z.object({
  name: z.string().min(1).max(200),
  ownerId: id,
  description: z.string().max(2000).default(""),
  imageUrl: z.url().max(2048).optional(),
  ownerProfile: z
    .object({
      id,
      username: z.string().max(100),
      name: z.string().max(200).optional(),
      avatarUrl: z.url().max(2048).optional(),
    })
    .optional(),
  following: z.boolean().optional(),
  pinned: z.boolean().optional(),
});
const member = z.object({
  id,
  username: z.string().max(100),
  name: z.string().max(200).optional(),
  avatarUrl: z.url().max(2048).optional(),
});
const page = z.object({
  cursor: z.string().max(2048).nullable(),
  nextCursor: z.string().max(2048).nullable(),
  members: z.array(member).max(80),
});
const now = () => Date.now();
const authenticate = createMiddleware<{ Bindings: Bindings }>(
  async (c, next) => {
    c.header("Cache-Control", "no-store");
    const token = c.env.LISTS_API_TOKEN;
    if (!token) return c.json({ error: "UNAVAILABLE" }, 503);
    const hash = async (s: string) =>
      new Uint8Array(
        await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
      );
    const a = await hash(c.req.header("Authorization") ?? "");
    const b = await hash("Bearer " + token);
    let mismatch = 0;
    for (let i = 0; i < a.length; i++) mismatch |= a[i]! ^ b[i]!;
    if (mismatch) return c.json({ error: "UNAUTHORIZED" }, 401);
    await next();
  },
);
lists.get("/lists", authenticate, async (c) => {
  const after = c.req.query("after");
  if (after === undefined && c.req.query("limit") === undefined) {
    const rows = await c.env.DB.prepare(
      "SELECT l.*, (SELECT COUNT(*) FROM members m WHERE m.list_id=l.id) AS member_count FROM lists l ORDER BY updated_at DESC LIMIT 1000",
    ).all();
    return c.json(rows.results);
  }
  const limit = Math.min(
    100,
    Math.max(1, Math.floor(Number(c.req.query("limit")) || 100)),
  );
  const rows = await c.env.DB.prepare(
    "SELECT l.*, (SELECT COUNT(*) FROM members m WHERE m.list_id=l.id) AS member_count FROM lists l WHERE id>? ORDER BY id LIMIT ?",
  )
    .bind(after ?? "", limit + 1)
    .all<{ id: string }>();
  const items = rows.results.slice(0, limit);
  return c.json({
    items,
    nextCursor: rows.results.length > limit ? items.at(-1)?.id : null,
  });
});
lists.put("/lists/:id", authenticate, async (c) => {
  const key = id.safeParse(c.req.param("id"));
  const data = metadata.safeParse(await c.req.json().catch(() => null));
  if (!key.success || !data.success)
    return c.json({ error: "INVALID_INPUT" }, 400);
  const v = data.data;
  if (v.ownerProfile && v.ownerProfile.id !== v.ownerId)
    return c.json({ error: "INVALID_OWNER" }, 400);
  await c.env.DB.prepare(
    "INSERT INTO lists(id,name,owner_id,description,updated_at,image_url,owner_profile,following,pinned) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,owner_id=excluded.owner_id,description=excluded.description,updated_at=excluded.updated_at,image_url=COALESCE(excluded.image_url,lists.image_url),owner_profile=COALESCE(excluded.owner_profile,lists.owner_profile),following=COALESCE(excluded.following,lists.following),pinned=COALESCE(excluded.pinned,lists.pinned)",
  )
    .bind(
      key.data,
      v.name,
      v.ownerId,
      v.description,
      now(),
      v.imageUrl ?? null,
      v.ownerProfile ? JSON.stringify(v.ownerProfile) : null,
      v.following === undefined ? null : Number(v.following),
      v.pinned === undefined ? null : Number(v.pinned),
    )
    .run();
  return c.json({ id: key.data });
});
lists.get("/lists/:id", authenticate, async (c) => {
  const row = await c.env.DB.prepare(
    "SELECT l.*, (SELECT COUNT(*) FROM members m WHERE m.list_id=l.id) AS member_count FROM lists l WHERE id=?",
  )
    .bind(c.req.param("id"))
    .first();
  return row ? c.json(row) : c.json({ error: "NOT_FOUND" }, 404);
});
lists.get("/lists/:id/members", authenticate, async (c) => {
  const after = c.req.query("after") ?? "";
  const rows = await c.env.DB.prepare(
    "SELECT user_id,profile,joined_at FROM members WHERE list_id=? AND user_id>? ORDER BY user_id LIMIT 101",
  )
    .bind(c.req.param("id"), after)
    .all<{ user_id: string; profile: string; joined_at: number }>();
  const items = rows.results.slice(0, 100);
  return c.json({
    items: items.map((r) => ({ ...r, profile: JSON.parse(r.profile) })),
    nextCursor: rows.results.length > 100 ? items.at(-1)?.user_id : null,
  });
});
lists.post("/lists/:id/refresh", authenticate, async (c) => {
  const db = c.env.DB;
  const listId = c.req.param("id");
  const key = crypto.randomUUID();
  const t = now();
  await db
    .prepare(
      "INSERT OR IGNORE INTO refreshes(id,list_id,status,created_at,updated_at) SELECT ?,id,'pending',?,? FROM lists WHERE id=?",
    )
    .bind(key, t, t, listId)
    .run();
  const row = await db
    .prepare(
      "SELECT * FROM refreshes WHERE list_id=? AND status IN ('pending','running')",
    )
    .bind(listId)
    .first();
  return row ? c.json(row, 202) : c.json({ error: "NOT_FOUND" }, 404);
});
lists.get("/refresh-history", authenticate, async (c) => {
  const rows = await c.env.DB.prepare(
    "SELECT r.*,l.name AS list_name,(SELECT COUNT(*) FROM refresh_members m WHERE m.refresh_id=r.id) AS staged_count FROM refreshes r JOIN lists l ON l.id=r.list_id ORDER BY r.updated_at DESC LIMIT 100",
  ).all();
  return c.json(rows.results);
});
lists.get("/refresh/pending", authenticate, async (c) => {
  const rows = await c.env.DB.prepare(
    "SELECT * FROM refreshes WHERE status IN ('pending','running') ORDER BY created_at LIMIT 100",
  ).all();
  return c.json(rows.results);
});
lists.get("/refresh/:id", authenticate, async (c) => {
  const row = await c.env.DB.prepare("SELECT * FROM refreshes WHERE id=?")
    .bind(c.req.param("id"))
    .first();
  return row ? c.json(row) : c.json({ error: "NOT_FOUND" }, 404);
});
lists.post("/refresh/:id/pages", authenticate, async (c) => {
  const parsed = page.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success)
    return c.json(
      {
        error: "INVALID_INPUT",
        issues: parsed.error.issues.map(({ path, code }) => ({ path, code })),
      },
      400,
    );
  const db = c.env.DB;
  const key = c.req.param("id");
  const v = parsed.data;
  if (v.nextCursor !== null && v.nextCursor === v.cursor)
    return c.json({ error: "INVALID_CURSOR" }, 400);
  const cursorKey = JSON.stringify(v.cursor);
  const digest = Array.from(
    new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(JSON.stringify(v)),
      ),
    ),
  )
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
  const previous = await db
    .prepare(
      "SELECT digest FROM refresh_pages WHERE refresh_id=? AND cursor_key=?",
    )
    .bind(key, cursorKey)
    .first<{ digest: string }>();
  if (previous)
    return previous.digest === digest
      ? c.json({ accepted: true, replayed: true })
      : c.json({ error: "CURSOR_CONFLICT" }, 409);
  if (v.nextCursor !== null) {
    const visited = await db
      .prepare(
        "SELECT 1 FROM refresh_pages WHERE refresh_id=? AND cursor_key=?",
      )
      .bind(key, JSON.stringify(v.nextCursor))
      .first();
    if (visited) return c.json({ error: "INVALID_CURSOR" }, 400);
  }
  const guard =
    "id=? AND status IN ('pending','running') AND terminal=0 AND cursor IS ?";
  const statements = v.members.map((m) =>
    db
      .prepare(
        "INSERT INTO refresh_members(refresh_id,user_id,profile) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM refreshes WHERE " +
          guard +
          ") ON CONFLICT(refresh_id,user_id) DO UPDATE SET profile=excluded.profile",
      )
      .bind(key, m.id, JSON.stringify(m), key, v.cursor),
  );
  statements.push(
    db
      .prepare(
        "INSERT INTO refresh_pages(refresh_id,cursor_key,digest) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM refreshes WHERE " +
          guard +
          ")",
      )
      .bind(key, cursorKey, digest, key, v.cursor),
  );
  statements.push(
    db
      .prepare(
        "UPDATE refreshes SET status='running',cursor=?,terminal=?,page_count=page_count+1,updated_at=? WHERE " +
          guard,
      )
      .bind(v.nextCursor, v.nextCursor === null ? 1 : 0, now(), key, v.cursor),
  );
  const result = await db.batch(statements);
  if (result.at(-1)?.meta.changes) return c.json({ accepted: true });
  const replay = await db
    .prepare(
      "SELECT digest FROM refresh_pages WHERE refresh_id=? AND cursor_key=?",
    )
    .bind(key, cursorKey)
    .first<{ digest: string }>();
  return replay?.digest === digest
    ? c.json({ accepted: true, replayed: true })
    : c.json({ error: "CURSOR_CONFLICT" }, 409);
});
lists.post("/refresh/:id/complete", authenticate, async (c) => {
  const db = c.env.DB;
  const key = c.req.param("id");
  const t = now();
  const guard =
    "SELECT list_id FROM refreshes WHERE id=? AND status='running' AND terminal=1";
  const result = await db.batch([
    db
      .prepare(
        "INSERT INTO member_history(list_id,user_id,action,occurred_at) SELECT m.list_id,m.user_id,'left',? FROM members m WHERE m.list_id IN (" +
          guard +
          ") AND NOT EXISTS(SELECT 1 FROM refresh_members s WHERE s.refresh_id=? AND s.user_id=m.user_id)",
      )
      .bind(t, key, key),
    db
      .prepare(
        "INSERT INTO member_history(list_id,user_id,action,occurred_at) SELECT r.list_id,s.user_id,'joined',? FROM refresh_members s JOIN refreshes r ON r.id=s.refresh_id WHERE r.id=? AND r.status='running' AND r.terminal=1 AND NOT EXISTS(SELECT 1 FROM members m WHERE m.list_id=r.list_id AND m.user_id=s.user_id)",
      )
      .bind(t, key),
    db
      .prepare(
        "DELETE FROM members WHERE list_id IN (" +
          guard +
          ") AND NOT EXISTS(SELECT 1 FROM refresh_members s WHERE s.refresh_id=? AND s.user_id=members.user_id)",
      )
      .bind(key, key),
    db
      .prepare(
        "INSERT INTO members(list_id,user_id,profile,joined_at) SELECT r.list_id,s.user_id,s.profile,? FROM refresh_members s JOIN refreshes r ON r.id=s.refresh_id WHERE r.id=? AND r.status='running' AND r.terminal=1 ON CONFLICT(list_id,user_id) DO UPDATE SET profile=excluded.profile",
      )
      .bind(t, key),
    db
      .prepare("UPDATE lists SET refreshed_at=? WHERE id IN (" + guard + ")")
      .bind(t, key),
    db
      .prepare(
        "UPDATE refreshes SET status='complete',updated_at=? WHERE id=? AND status='running' AND terminal=1",
      )
      .bind(t, key),
    db
      .prepare(
        "DELETE FROM refresh_members WHERE refresh_id=? AND EXISTS(SELECT 1 FROM refreshes WHERE id=? AND status='complete')",
      )
      .bind(key, key),
  ]);
  const completed = await db
    .prepare("SELECT status FROM refreshes WHERE id=?")
    .bind(key)
    .first<{ status: string }>();
  return result[5]?.meta.changes || completed?.status === "complete"
    ? c.json({ complete: true })
    : c.json({ error: "INCOMPLETE_REFRESH" }, 409);
});
lists.post("/refresh/:id/fail", authenticate, async (c) => {
  const key = c.req.param("id");
  const failure = z
    .object({
      detail: z.string().max(2000).optional(),
      error: z.string().max(2000).optional(),
    })
    .safeParse(await c.req.json().catch(() => ({})));
  if (!failure.success) return c.json({ error: "INVALID_INPUT" }, 400);
  const detail = failure.data.detail ?? failure.data.error ?? null;
  const result = await c.env.DB.batch([
    c.env.DB.prepare(
      "UPDATE refreshes SET status='failed',error=?,updated_at=? WHERE id=? AND status IN ('pending','running')",
    ).bind(detail, now(), key),
    c.env.DB.prepare(
      "DELETE FROM refresh_members WHERE refresh_id=? AND EXISTS(SELECT 1 FROM refreshes WHERE id=? AND status='failed')",
    ).bind(key, key),
  ]);
  return result[0]?.meta.changes
    ? c.json({ failed: true })
    : c.json({ error: "NOT_ACTIVE" }, 409);
});
lists.get("/users", authenticate, async (c) => {
  const after = c.req.query("after");
  const paged = after !== undefined || c.req.query("limit") !== undefined;
  const limit = paged
    ? Math.min(
        100,
        Math.max(1, Math.floor(Number(c.req.query("limit")) || 100)),
      )
    : 1000;
  const rows = await c.env.DB.prepare(
    "SELECT m.user_id,(SELECT p.profile FROM members p JOIN lists l ON l.id=p.list_id WHERE p.user_id=m.user_id ORDER BY l.refreshed_at DESC,p.list_id LIMIT 1) AS profile,json_group_array(m.list_id) AS list_ids FROM members m WHERE m.user_id>? GROUP BY m.user_id ORDER BY m.user_id LIMIT ?",
  )
    .bind(after ?? "", limit + 1)
    .all<{ user_id: string; profile: string; list_ids: string }>();
  const items = rows.results.slice(0, limit).map((r) => ({
    id: r.user_id,
    profile: JSON.parse(r.profile),
    listIds: JSON.parse(r.list_ids),
  }));
  return c.json(
    paged
      ? {
          items,
          nextCursor: rows.results.length > limit ? items.at(-1)?.id : null,
        }
      : items,
  );
});
lists.get("/backup", authenticate, async (c) => {
  const db = c.env.DB;
  const [catalog, members] = await db.batch([
    db.prepare("SELECT * FROM lists ORDER BY id"),
    db.prepare("SELECT * FROM members ORDER BY list_id,user_id"),
  ]);
  return c.json({
    format: "mosaico-lists",
    version: 1,
    exportedAt: new Date().toISOString(),
    lists: catalog?.results ?? [],
    members: members?.results ?? [],
  });
});
lists.post("/backup/import", authenticate, async (c) => {
  const schema = z.object({
    format: z.literal("mosaico-lists"),
    version: z.literal(1),
    lists: z
      .array(
        z.object({
          id,
          name: z.string().min(1).max(200),
          owner_id: id,
          description: z.string().max(2000).default(""),
          image_url: z.url().max(2048).nullish(),
          following: z.union([z.literal(0), z.literal(1)]).nullish(),
          pinned: z.union([z.literal(0), z.literal(1)]).nullish(),
        }),
      )
      .max(80),
    members: z
      .array(
        z.object({
          list_id: id,
          user_id: id,
          profile: z.union([z.string().max(8192), member]),
          joined_at: z.number().int().nonnegative(),
        }),
      )
      .max(80),
  });
  const parsed = schema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "INVALID_BACKUP" }, 400);
  const v = parsed.data;
  const profiles = [];
  for (const m of v.members) {
    let raw: unknown = m.profile;
    if (typeof raw === "string") {
      try {
        raw = JSON.parse(raw);
      } catch {
        return c.json({ error: "INVALID_PROFILE" }, 400);
      }
    }
    const p = member.safeParse(raw);
    if (!p.success || p.data.id !== m.user_id)
      return c.json({ error: "INVALID_PROFILE" }, 400);
    profiles.push({ ...m, profile: JSON.stringify(p.data) });
  }
  const db = c.env.DB;
  const t = now();
  const statements = [
    ...v.lists.map((l) =>
      db
        .prepare(
          "INSERT INTO lists(id,name,owner_id,description,updated_at,image_url,following,pinned) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING",
        )
        .bind(
          l.id,
          l.name,
          l.owner_id,
          l.description,
          t,
          l.image_url ?? null,
          l.following ?? null,
          l.pinned ?? null,
        ),
    ),
    ...profiles.map((m) =>
      db
        .prepare(
          "INSERT INTO members(list_id,user_id,profile,joined_at) VALUES(?,?,?,?) ON CONFLICT(list_id,user_id) DO NOTHING",
        )
        .bind(m.list_id, m.user_id, m.profile, m.joined_at),
    ),
  ];
  if (statements.length > 80)
    return c.json({ error: "BATCH_TOO_LARGE", maxRecords: 80 }, 400);
  if (statements.length) await db.batch(statements);
  return c.json({
    accepted: true,
    mode: "merge",
    lists: v.lists.length,
    members: v.members.length,
  });
});
registerOperations(lists, authenticate);
registerSmartLists(lists, authenticate);
lists.get("/captures/destination/default", authenticate, async (c) => {
  try {
    const destinationId = await resolveCaptureDestination(c.env);

    return c.json({ ok: true, destinationId });
  } catch {
    return c.json(
      {
        error: "DEFAULT_DESTINATION_UNAVAILABLE",
      },
      503,
    );
  }
});

registerSmartCapture(lists, authenticate);

export default lists;
