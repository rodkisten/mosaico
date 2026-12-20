import { Hono } from "hono";
import { createMiddleware } from "hono/factory";

export type RelayBindings = {
  RELAY?: Fetcher;
  RELAY_TOKEN?: string;
  RELAY_ADMIN_TOKEN?: string;
};

const relay = new Hono<{ Bindings: RelayBindings }>();

const authenticate = createMiddleware<{ Bindings: RelayBindings }>(
  async (c, next) => {
    c.header("Cache-Control", "no-store");
    const token = c.env.RELAY_ADMIN_TOKEN;
    if (!token) return c.json({ error: "UNAVAILABLE" }, 503);
    const hash = async (value: string) =>
      new Uint8Array(
        await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
      );
    const actual = await hash(c.req.header("Authorization") ?? "");
    const expected = await hash("Bearer " + token);
    let mismatch = 0;
    for (let i = 0; i < actual.length; i++) {
      mismatch |= actual[i]! ^ expected[i]!;
    }
    if (mismatch) return c.json({ error: "UNAUTHORIZED" }, 401);
    await next();
  },
);

relay.use("*", authenticate);

relay.get("*", async (c) => {
  const path = new URL(c.req.url).pathname;
  if (
    !/^\/v1\/relay\/(overview|queue|deliveries|channel-stats|channels|media(?:\/[A-Za-z0-9_:%.-]+)?)$/.test(
      path,
    )
  ) {
    return c.json({ error: "NOT_FOUND" }, 404);
  }
  const key = path.split("/").at(-1) ?? "";
  if (key.includes("%") || key === "." || key === "..") {
    return c.json({ error: "INVALID_PATH" }, 400);
  }
  const { RELAY, RELAY_TOKEN } = c.env;
  if (!RELAY || !RELAY_TOKEN) {
    return c.json({ error: "RELAY_UNAVAILABLE" }, 503);
  }
  const url = new URL("https://telegram.migos.club");
  const upstream = path.slice("/v1/relay".length);
  url.pathname = [
    "/overview",
    "/queue",
    "/deliveries",
    "/channel-stats",
  ].includes(upstream)
    ? "/relay/admin" + upstream
    : upstream;
  url.search = new URL(c.req.url).search;
  try {
    const response = await RELAY.fetch(
      new Request(url, {
        headers: {
          Authorization: "Bearer " + RELAY_TOKEN,
          Accept: "application/json",
        },
        redirect: "manual",
      }),
    );
    if (
      (response.status >= 300 && response.status < 400) ||
      !response.headers.get("Content-Type")?.includes("application/json")
    ) {
      return c.json({ error: "INVALID_RELAY_RESPONSE" }, 502);
    }
    const headers = new Headers({
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    const trace = response.headers.get("X-Relay-Trace-Id");
    if (trace) headers.set("X-Relay-Trace-Id", trace);
    return new Response(response.body, { status: response.status, headers });
  } catch {
    return c.json({ error: "RELAY_UNREACHABLE" }, 502);
  }
});

export default relay;
