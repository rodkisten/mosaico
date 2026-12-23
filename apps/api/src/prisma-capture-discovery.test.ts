import { describe, expect, it, vi } from "vitest";

import { createCaptureDiscovery } from "./prisma-capture-discovery.ts";

import { createCaptureScheduler } from "./prisma-capture-scheduler.ts";

const token = "a".repeat(40);

const likes = {
  account_id: "100",
  source_id: "likes",
  kind: "likes",
  list_id: null,
  cursor: null,
  next_run_at: null,
};

const list = {
  ...likes,
  source_id: "list:200",
  kind: "list",
  list_id: "200",
};

const config = {
  environment: "development" as const,
  origin: "https://dev.mosaico.migos.club",
  token,
};

function fixture(items: unknown[] = [likes]) {
  const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ items }));

  const discovery = createCaptureDiscovery({
    ...config,
    fetchImpl,
  });

  return { fetchImpl, discovery };
}

describe("Prisma capture discovery · 1", () => {
  it("returns validated scheduler sources", async () => {
    const f = fixture([likes, list]);

    expect(await f.discovery.discover()).toEqual([
      {
        account_id: "100",
        source_id: "likes",
      },
      {
        account_id: "100",
        source_id: "list:200",
      },
    ]);
  });

  it("supports an empty queue", async () => {
    const f = fixture([]);

    expect(await f.discovery.discover()).toEqual([]);
  });

  it("uses the authenticated fixed endpoint", async () => {
    const f = fixture();

    await f.discovery.discover();

    expect(f.fetchImpl).toHaveBeenCalledWith(
      config.origin + "/v1/captures/due?limit=50",
      expect.objectContaining({
        method: "GET",
        redirect: "error",
        cache: "no-store",
        headers: {
          Accept: "application/json",
          Authorization: "Bearer " + token,
        },
      }),
    );
  });

  it("does not authenticate the health request", async () => {
    const f = fixture();

    f.fetchImpl.mockResolvedValueOnce(
      Response.json({
        status: "ok",
        database: "ok",
        environment: "development",
      }),
    );

    expect(await f.discovery.check()).toEqual({
      ready: true,
      environment: "development",
    });

    expect(f.fetchImpl).toHaveBeenCalledWith(
      config.origin + "/health",
      expect.objectContaining({
        headers: {
          Accept: "application/json",
        },
      }),
    );
  });

  it("rejects an environment mismatch", () => {
    expect(() =>
      createCaptureDiscovery({
        ...config,
        origin: "https://mosaico.migos.club",
      }),
    ).toThrow("ENVIRONMENT_MISMATCH");
  });
});

describe("Prisma capture discovery · 2", () => {
  it("rejects an arbitrary origin", () => {
    expect(() =>
      createCaptureDiscovery({
        ...config,
        origin: "https://example.com",
      }),
    ).toThrow("ENVIRONMENT_MISMATCH");
  });

  it("rejects an invalid token", () => {
    expect(() =>
      createCaptureDiscovery({
        ...config,
        token: "invalid",
      }),
    ).toThrow("INVALID_TOKEN");
  });

  it("rejects invalid timeout configuration", () => {
    expect(() =>
      createCaptureDiscovery({
        ...config,
        timeoutMs: 0,
      }),
    ).toThrow("INVALID_TIMEOUT");
  });

  it("rejects an unhealthy database", async () => {
    const f = fixture();

    f.fetchImpl.mockResolvedValueOnce(
      Response.json({
        status: "ok",
        database: "error",
        environment: "development",
      }),
    );

    await expect(f.discovery.check()).rejects.toThrow("API_UNAVAILABLE");
  });

  it("rejects a remote environment mismatch", async () => {
    const f = fixture();

    f.fetchImpl.mockResolvedValueOnce(
      Response.json({
        status: "ok",
        database: "ok",
        environment: "production",
      }),
    );

    await expect(f.discovery.check()).rejects.toThrow("ENVIRONMENT_MISMATCH");
  });

  for (const status of [401, 403]) {
    it("rejects HTTP " + status, async () => {
      const f = fixture();

      f.fetchImpl.mockResolvedValueOnce(new Response(null, { status }));

      await expect(f.discovery.discover()).rejects.toThrow(
        "AUTHORIZATION_FAILED",
      );
    });
  }

  it("rejects upstream failures", async () => {
    const f = fixture();

    f.fetchImpl.mockResolvedValueOnce(new Response(null, { status: 503 }));

    await expect(f.discovery.discover()).rejects.toThrow("API_UNAVAILABLE");
  });
});

describe("Prisma capture discovery · 3", () => {
  it("rejects malformed account identifiers", async () => {
    const f = fixture([{ ...likes, account_id: 100 }]);

    await expect(f.discovery.discover()).rejects.toThrow("INVALID_DISCOVERY");
  });

  it("rejects mismatched list identifiers", async () => {
    const f = fixture([{ ...list, list_id: "300" }]);

    await expect(f.discovery.discover()).rejects.toThrow("INVALID_DISCOVERY");
  });

  it("rejects duplicate sources", async () => {
    const f = fixture([likes, likes]);

    await expect(f.discovery.discover()).rejects.toThrow("INVALID_DISCOVERY");
  });

  it("rejects more than 50 sources", async () => {
    const f = fixture(
      Array.from({ length: 51 }, (_, index) => ({
        ...likes,
        account_id: String(index + 1),
      })),
    );

    await expect(f.discovery.discover()).rejects.toThrow("INVALID_DISCOVERY");
  });

  it("rejects oversized declared responses", async () => {
    const f = fixture();

    f.fetchImpl.mockResolvedValueOnce(
      new Response("{}", {
        headers: {
          "content-length": "524289",
        },
      }),
    );

    await expect(f.discovery.discover()).rejects.toThrow("RESPONSE_TOO_LARGE");
  });

  it("rejects oversized streamed responses", async () => {
    const f = fixture();

    f.fetchImpl.mockResolvedValueOnce(new Response("x".repeat(524289)));

    await expect(f.discovery.discover()).rejects.toThrow("RESPONSE_TOO_LARGE");
  });

  it("honors cancellation before fetch", async () => {
    const f = fixture();
    const controller = new AbortController();

    controller.abort();

    await expect(f.discovery.discover(controller.signal)).rejects.toThrow();

    expect(f.fetchImpl).not.toHaveBeenCalled();
  });
});

describe("Prisma capture discovery · 4", () => {
  it("keeps the scheduler idle on an empty queue", async () => {
    const f = fixture([]);

    const execute = vi.fn(async () => ({
      code: "OK",
    }));

    const scheduler = createCaptureScheduler({
      discover: f.discovery.discover,
      execute,
    });

    expect(await scheduler.tick()).toEqual({
      code: "IDLE",
      executed: 0,
    });

    expect(execute).not.toHaveBeenCalled();
  });

  it("never executes malformed discovery", async () => {
    const f = fixture([{ ...likes, source_id: "invalid" }]);

    const execute = vi.fn(async () => ({
      code: "OK",
    }));

    const scheduler = createCaptureScheduler({
      discover: f.discovery.discover,
      execute,
    });

    expect(await scheduler.tick()).toEqual({
      code: "DISCOVERY_UNAVAILABLE",
      executed: 0,
    });

    expect(execute).not.toHaveBeenCalled();
  });
});
