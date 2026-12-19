type Statement = {
  bind(...values: (string | number | null)[]): Statement;
  all(): Promise<{ results: unknown[] }>;
  run(): Promise<unknown>;
};
export type MemoryDB = { prepare(sql: string): Statement };

const headers = { "Cache-Control": "no-store" };
const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers });

type StringReader = (key: string, max: number, empty?: boolean) => string;

function deleteQuery(db: MemoryDB, str: StringReader): Statement {
  return db
    .prepare("DELETE FROM search_queries WHERE id=?")
    .bind(str("id", 80));
}

function saveQuery(
  db: MemoryDB,
  str: StringReader,
  method: string,
  body: Record<string, unknown>,
  prefs: () => string,
): Statement {
  return db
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
}

function saveHistory(db: MemoryDB, str: StringReader): Statement {
  const sort = str("sort", 4);
  if (sort !== "live" && sort !== "top") throw new Error("Invalid sort");
  return db
    .prepare(
      "INSERT INTO search_history(id,query,sort) VALUES(?,?,?) ON CONFLICT(query,sort) DO UPDATE SET use_count=use_count+1,last_used_at=unixepoch()",
    )
    .bind(crypto.randomUUID(), str("query", 8000), sort);
}

function deleteHistory(db: MemoryDB, str: StringReader): Statement {
  return db
    .prepare("DELETE FROM search_history WHERE id=?")
    .bind(str("id", 80));
}

function mutateFavorite(
  db: MemoryDB,
  str: StringReader,
  method: string,
  body: Record<string, unknown>,
): Statement {
  const kind = str("kind", 7);
  const value = str("value", 300);
  if (!["user", "hashtag", "list"].includes(kind))
    throw new Error("Invalid kind");
  return method === "DELETE"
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
}

function saveDraft(
  db: MemoryDB,
  str: StringReader,
  prefs: () => string,
): Statement {
  return db
    .prepare(
      "INSERT INTO search_drafts(id,query,preferences) VALUES('default',?,?) ON CONFLICT(id) DO UPDATE SET query=excluded.query,preferences=excluded.preferences,revision=revision+1,updated_at=unixepoch()",
    )
    .bind(str("query", 8000, true), prefs());
}

function mutation(
  db: MemoryDB,
  path: string,
  method: string,
  body: Record<string, unknown>,
): Statement | null {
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
  if (path === "queries" && method === "DELETE") {
    return deleteQuery(db, str);
  }
  if (path === "queries" && (method === "POST" || method === "PUT")) {
    return saveQuery(db, str, method, body, prefs);
  }
  if (path === "history" && method === "POST") {
    return saveHistory(db, str);
  }
  if (path === "history" && method === "DELETE") {
    return deleteHistory(db, str);
  }
  if (path === "terms") {
    const term = str("term", 300);
    return method === "DELETE"
      ? db.prepare("DELETE FROM search_terms WHERE term=?").bind(term)
      : db
          .prepare("INSERT OR IGNORE INTO search_terms(term) VALUES(?)")
          .bind(term);
  }
  if (path === "favorites") {
    return mutateFavorite(db, str, method, body);
  }
  if (path === "drafts" && method === "PUT") {
    return saveDraft(db, str, prefs);
  }
  return null;
}

async function patchDraft(request: Request, db: MemoryDB) {
  try {
    const raw = await request.text();
    if (raw.length > 32768) return reply({ error: "Payload too large" }, 413);
    const body = JSON.parse(raw);
    if (
      !Number.isSafeInteger(body.revision) ||
      body.revision < 0 ||
      typeof body.query !== "string" ||
      body.query.length > 8000
    )
      return reply({ error: "Invalid draft" }, 400);
    const preferences = JSON.stringify(body.preferences ?? {});
    const sql =
      body.revision === 0
        ? "INSERT INTO search_drafts(id,query,preferences) VALUES('default',?,?) ON CONFLICT(id) DO NOTHING RETURNING revision"
        : "UPDATE search_drafts SET query=?,preferences=?,revision=revision+1,updated_at=unixepoch() WHERE id='default' AND revision=? RETURNING revision";
    const statement = db.prepare(sql);
    const result = await (
      body.revision === 0
        ? statement.bind(body.query, preferences)
        : statement.bind(body.query, preferences, body.revision)
    ).all();
    return result.results.length
      ? reply(result.results[0])
      : reply({ error: "Revision conflict" }, 409);
  } catch {
    return reply({ error: "Unable to save draft" }, 400);
  }
}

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
    terms:
      "SELECT term FROM search_terms ORDER BY created_at DESC, term LIMIT 500",
    drafts: "SELECT * FROM search_drafts WHERE id = 'default'",
  };
  if (path === "drafts" && method === "PATCH") {
    return patchDraft(request, db);
  }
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
    const statement = mutation(db, path, method, body);
    if (!statement) {
      return reply({ error: "Not found" }, 404);
    }
    await statement.run();
    return reply({ ok: true });
  } catch {
    return reply({ error: "Unable to save memory" }, 400);
  }
}
