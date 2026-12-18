type Env = {
  ASSETS: { fetch(request: Request): Promise<Response> };
  DB: { prepare(sql: string): { all(): Promise<{ results: unknown[] }> } };
  SEARCH_CATALOG_TOKEN?: string;
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (new URL(request.url).pathname !== "/api/catalog") {
      return env.ASSETS.fetch(request);
    }
    const headers = { "Cache-Control": "no-store" };
    if (request.method !== "GET") return new Response(null, { status: 405, headers });
    const token = env.SEARCH_CATALOG_TOKEN;
    if (!token || request.headers.get("Authorization") !== "Bearer " + token) {
      return new Response(null, { status: 401, headers });
    }
    const { results } = await env.DB.prepare(
      "SELECT id, name, image_url FROM lists ORDER BY name LIMIT 5000",
    ).all();
    return Response.json(results, { headers });
  },
};
