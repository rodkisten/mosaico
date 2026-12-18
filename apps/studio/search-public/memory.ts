type Statement = {
  bind(...values: (string | number | null)[]): Statement;
  all(): Promise<{ results: unknown[] }>;
  run(): Promise<unknown>;
};
export type MemoryDB = { prepare(sql: string): Statement };

const headers = { "Cache-Control": "no-store" };
const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers });

export async function memory(request: Request, db: MemoryDB, token?: string) {
  if (!token || request.headers.get("Authorization") !== "Bearer " + token) {
    return reply({ error: "Unauthorized" }, 401);
  }
  const path = new URL(request.url).pathname.slice("/api/memory/".length);
  const method = request.method;
  const queries: Record<string, string> = {
    queries:
      "SELECT * FROM search_queries ORDER BY pinned DESC, updated_at DESC LIMIT 500",
    history:
      "SELECT * FROM search_history ORDER BY last_used_at DESC LIMIT 200",
    favorites:
      "SELECT * FROM search_favorites ORDER BY created_at DESC LIMIT 500",
    drafts: "SELECT * FROM search_drafts WHERE id = 'default'",
  };
  if (method === "GET" && Object.hasOwn(queries, path)) {
    return reply((await db.prepare(queries[path]).all()).results);
  }
  if (!["POST", "PUT", "DELETE"].includes(method))
    return reply({ error: "Method not allowed" }, 405);
  try {
    const raw = await request.text();
    if (raw.length > 32768) return reply({ error: "Payload too large" }, 413);
    const body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body))
      return reply({ error: "Invalid body" }, 400);
    const str = (key: string, max: number, empty = false): string => {
      const value = body[key];
      if (
        typeof value !== "string" ||
        value.length > max ||
        (!empty && !value.trim())
      )
        throw new Error("Invalid " + key);
      return value;
    };
    const prefs = () => JSON.stringify(body.preferences ?? {});
    let statement: Statement;
    if (path === "queries" && method === "DELETE") {
      statement = db
        .prepare("DELETE FROM search_queries WHERE id=?")
        .bind(str("id", 80));
    } else if (path === "queries" && (method === "POST" || method === "PUT")) {
      statement = db
        .prepare(
          "INSERT INTO search_queries(id,name,query,preferences,pinned) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,query=excluded.query,preferences=excluded.preferences,pinned=excluded.pinned,updated_at=unixepoch()",
        )
        .bind(
          method === "POST" ? crypto.randomUUID() : str("id", 80),
          str("name", 160),
          str("query", 8000),
          prefs(),
          body.pinned === true ? 1 : 0,
        );
    } else if (path === "history" && method === "POST") {
      const sort = str("sort", 4);
      if (sort !== "live" && sort !== "top") throw new Error("Invalid sort");
      statement = db
        .prepare(
          "INSERT INTO search_history(id,query,sort) VALUES(?,?,?) ON CONFLICT(query,sort) DO UPDATE SET use_count=use_count+1,last_used_at=unixepoch()",
        )
        .bind(crypto.randomUUID(), str("query", 8000), sort);
    } else if (path === "history" && method === "DELETE") {
      statement = db
        .prepare("DELETE FROM search_history WHERE id=?")
        .bind(str("id", 80));
    } else if (path === "favorites") {
      const kind = str("kind", 7);
      const value = str("value", 300);
      if (!["user", "hashtag", "list"].includes(kind))
        throw new Error("Invalid kind");
      statement =
        method === "DELETE"
          ? db
              .prepare("DELETE FROM search_favorites WHERE kind=? AND value=?")
              .bind(kind, value)
          : db
              .prepare(
                "INSERT INTO search_favorites(kind,value,label) VALUES(?,?,?) ON CONFLICT(kind,value) DO UPDATE SET label=excluded.label",
              )
              .bind(
                kind,
                value,
                typeof body.label === "string" ? str("label", 300, true) : null,
              );
    } else if (path === "drafts" && method === "PUT") {
      statement = db
        .prepare(
          "INSERT INTO search_drafts(id,query,preferences) VALUES('default',?,?) ON CONFLICT(id) DO UPDATE SET query=excluded.query,preferences=excluded.preferences,revision=revision+1,updated_at=unixepoch()",
        )
        .bind(str("query", 8000, true), prefs());
    } else {
      return reply({ error: "Not found" }, 404);
    }
    await statement.run();
    return reply({ ok: true });
  } catch {
    return reply({ error: "Unable to save memory" }, 400);
  }
}
