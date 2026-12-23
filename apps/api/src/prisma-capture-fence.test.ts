import { describe, expect, it, vi } from "vitest";

import { createCaptureFence } from "./prisma-capture-fence.ts";

import type { DomainRequest } from "./prisma-domain-transport.ts";

function healthy(overrides: Record<string, unknown> = {}) {
  return {
    state: "running",
    draining: 0,
    mosaicoCaptureDomain: true,
    mosaicoListEnvironment: "development",
    contractRegistry: {
      state: "ready",
    },
    ...overrides,
  };
}

function fixture(health: unknown = healthy()) {
  const request = vi.fn<DomainRequest>(async (operation) => {
    if (operation === "health") {
      return health;
    }

    return { code: "OK" };
  });

  return {
    request,
    fence: createCaptureFence(request, "development"),
  };
}

describe("Prisma capture environment fence", () => {
  it("accepts matching environment", async () => {
    const f = fixture();

    expect(await f.fence.check()).toEqual({
      ready: true,
      environment: "development",
    });
  });

  it("rejects production daemon", async () => {
    const f = fixture(
      healthy({
        mosaicoListEnvironment: "production",
      }),
    );

    await expect(f.fence.check()).rejects.toThrow("ENVIRONMENT_MISMATCH");
  });

  it("rejects disabled capture domain", async () => {
    const f = fixture(
      healthy({
        mosaicoCaptureDomain: false,
      }),
    );

    await expect(f.fence.check()).rejects.toThrow("DAEMON_NOT_READY");
  });

  it("rejects draining daemon", async () => {
    const f = fixture(
      healthy({
        draining: 1,
      }),
    );

    await expect(f.fence.check()).rejects.toThrow("DAEMON_NOT_READY");
  });

  it("rejects stopped daemon", async () => {
    const f = fixture(
      healthy({
        state: "stopped",
      }),
    );

    await expect(f.fence.check()).rejects.toThrow("DAEMON_NOT_READY");
  });

  it("rejects unavailable registry", async () => {
    const f = fixture(
      healthy({
        contractRegistry: {
          state: "unavailable",
        },
      }),
    );

    await expect(f.fence.check()).rejects.toThrow("DAEMON_NOT_READY");
  });

  it("rejects incomplete health response", async () => {
    const f = fixture({});

    await expect(f.fence.check()).rejects.toThrow("DAEMON_NOT_READY");
  });

  it("sanitizes transport failures", async () => {
    const f = fixture();

    f.request.mockRejectedValueOnce(new Error("private detail"));

    await expect(f.fence.check()).rejects.toThrow("DAEMON_UNAVAILABLE");
  });
});

describe("Prisma capture dispatch fence", () => {
  it("checks before session creation", async () => {
    const f = fixture();

    await f.fence.request("session.create", {});

    expect(f.request.mock.calls.map((call) => call[0])).toEqual([
      "health",
      "session.create",
    ]);
  });

  it("blocks creation on mismatch", async () => {
    const f = fixture(
      healthy({
        mosaicoListEnvironment: "production",
      }),
    );

    await expect(f.fence.request("session.create", {})).rejects.toThrow(
      "ENVIRONMENT_MISMATCH",
    );

    expect(f.request).toHaveBeenCalledTimes(1);
  });

  it("rechecks before capture dispatch", async () => {
    const f = fixture();

    await f.fence.request("session.create", {});

    f.request.mockResolvedValueOnce(
      healthy({
        mosaicoListEnvironment: "production",
      }),
    );

    await expect(
      f.fence.request("mosaico.capture.run", {
        sessionId: "fixture",
        accountId: "100",
        sourceId: "likes",
      }),
    ).rejects.toThrow("ENVIRONMENT_MISMATCH");

    expect(f.request.mock.calls.map((call) => call[0])).toEqual([
      "health",
      "session.create",
      "health",
    ]);
  });

  it("always permits session cleanup", async () => {
    const f = fixture(
      healthy({
        mosaicoListEnvironment: "production",
      }),
    );

    await f.fence.request("session.close", { sessionId: "fixture" });

    expect(f.request).toHaveBeenCalledExactlyOnceWith(
      "session.close",
      { sessionId: "fixture" },
      undefined,
    );
  });
});

describe("Prisma capture cancellation fence", () => {
  it("honors cancellation", async () => {
    const f = fixture();

    const controller = new AbortController();

    controller.abort();

    await expect(f.fence.check(controller.signal)).rejects.toThrow();

    expect(f.request).not.toHaveBeenCalled();
  });

  it("passes bounded cancellation to health", async () => {
    const f = fixture();

    await f.fence.check();

    expect(f.request.mock.calls[0][2]).toBeInstanceOf(AbortSignal);
  });
});

describe("canonical daemon draining counter", () => {
  it.each([false, true, "0", null, undefined, -1, 0.5, 2])(
    "rejects invalid or nonzero counter %s",
    async (draining) => {
      const f = fixture(healthy({ draining }));

      await expect(f.fence.request("session.create", {})).rejects.toThrow(
        "DAEMON_NOT_READY",
      );

      expect(f.request).toHaveBeenCalledTimes(1);
    },
  );

  it("accepts the actual numeric zero counter", async () => {
    const f = fixture(healthy({ draining: 0 }));

    expect(await f.fence.check()).toEqual({
      ready: true,
      environment: "development",
    });
  });

  it("blocks capture while sessions are draining", async () => {
    const f = fixture(healthy({ draining: 3 }));

    await expect(
      f.fence.request("mosaico.capture.run", {
        sessionId: "fixture",
        accountId: "100",
        sourceId: "likes",
      }),
    ).rejects.toThrow("DAEMON_NOT_READY");

    expect(f.request).toHaveBeenCalledTimes(1);
  });

  it("permits cleanup while sessions are draining", async () => {
    const f = fixture(healthy({ draining: 1 }));

    await f.fence.request("session.close", { sessionId: "fixture" });

    expect(f.request).toHaveBeenCalledExactlyOnceWith(
      "session.close",
      { sessionId: "fixture" },
      undefined,
    );
  });
});
