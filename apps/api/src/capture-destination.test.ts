import { describe, expect, it, vi } from "vitest";
import lists from "./lists";

const token = "fixture-capture-token";
const relayToken = "fixture-relay-token";

function fixture(payload: unknown, status = 200) {
  const fetch = vi.fn(async (request: Request) => {
    expect(request.method).toBe("GET");
    expect(request.body).toBeNull();
    expect(request.redirect).toBe("manual");
    expect(request.url).toBe(
      "https://relay.internal/relay/destination/default",
    );
    expect(request.headers.get("Authorization")).toBe(`Bearer ${relayToken}`);

    return Response.json(payload, { status });
  });

  const env = {
    DB: {} as D1Database,
    LISTS_API_TOKEN: token,
    RELAY_TOKEN: relayToken,
    RELAY: { fetch } as unknown as Fetcher,
  };

  return { env, fetch };
}

function request(env: ReturnType<typeof fixture>["env"], authorized = true) {
  return lists.request(
    "/captures/destination/default",
    {
      headers: authorized ? { Authorization: `Bearer ${token}` } : {},
    },
    env,
  );
}

describe("capture destination", () => {
  it("resolves the authenticated default", async () => {
    const { env, fetch } = fixture({
      ok: true,
      destinationId: "-100123:42",
    });

    const response = await request(env);

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({
      ok: true,
      destinationId: "-100123:42",
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("rejects unauthorized callers before Relay access", async () => {
    const { env, fetch } = fixture({});

    expect((await request(env, false)).status).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each(["default", "@channel", "", "invalid"])(
    "rejects invalid destination %s",
    async (destinationId) => {
      const { env } = fixture({ ok: true, destinationId });

      expect((await request(env)).status).toBe(503);
    },
  );

  it("sanitizes upstream failures", async () => {
    const { env } = fixture(
      {
        error: "private upstream diagnostic",
      },
      503,
    );

    const response = await request(env);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: "DEFAULT_DESTINATION_UNAVAILABLE",
    });
  });

  it("fails closed without Relay credentials", async () => {
    const { env, fetch } = fixture({});

    env.RELAY_TOKEN = "";

    expect((await request(env)).status).toBe(503);
    expect(fetch).not.toHaveBeenCalled();
  });
});
