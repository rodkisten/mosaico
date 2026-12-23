import { describe, expect, it, vi } from "vitest";

import {
  checkCaptureRelayFence,
  runCaptureRelayTick,
  type CaptureRelayEnvironment,
} from "../src/capture-relay-runtime";

function fixture() {
  const fetch = vi.fn();
  const prepare = vi.fn();

  const env: CaptureRelayEnvironment = {
    ENVIRONMENT: "production",
    CAPTURE_RELAY_CONSUMER: "enabled",
    RELAY: { fetch } as unknown as Fetcher,
    RELAY_TOKEN: "fixture-token",
    DB: { prepare } as unknown as D1Database,
  };

  const dispatch = vi.fn(async () => ({
    claimed: 0,
    submitted: 0,
    reconciled: 0,
    sent: 0,
    failed: 0,
    uncertain: 0,
    deferred: 0,
    leaseLost: 0,
  }));

  return {
    env,
    fetch,
    prepare,
    dispatch,
  };
}

describe("capture relay activation fence", () => {
  it.each(["development", "dev", "preview", "staging", "test", "", undefined])(
    "blocks environment %s",
    async (environment) => {
      const { env, dispatch, fetch, prepare } = fixture();

      env.ENVIRONMENT = environment;

      expect(await runCaptureRelayTick(env, dispatch)).toEqual({
        code: "SKIPPED",
        reason: "ENVIRONMENT_BLOCKED",
      });

      expect(dispatch).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
      expect(prepare).not.toHaveBeenCalled();
    },
  );

  it.each([undefined, "", "disabled", "true", "1", "ENABLED", " enabled "])(
    "requires explicit activation: %s",
    async (flag) => {
      const { env, dispatch } = fixture();

      env.CAPTURE_RELAY_CONSUMER = flag;

      expect(await runCaptureRelayTick(env, dispatch)).toEqual({
        code: "SKIPPED",
        reason: "CONSUMER_DISABLED",
      });

      expect(dispatch).not.toHaveBeenCalled();
    },
  );

  it("blocks missing service binding", async () => {
    const { env, dispatch } = fixture();

    delete env.RELAY;

    expect(await runCaptureRelayTick(env, dispatch)).toEqual({
      code: "SKIPPED",
      reason: "BINDING_UNAVAILABLE",
    });

    expect(dispatch).not.toHaveBeenCalled();
  });

  it.each([undefined, "", " ", "invalid token", "x".repeat(4097)])(
    "rejects invalid credentials",
    async (token) => {
      const { env, dispatch } = fixture();

      env.RELAY_TOKEN = token;

      expect(await runCaptureRelayTick(env, dispatch)).toEqual({
        code: "SKIPPED",
        reason: "AUTH_UNAVAILABLE",
      });

      expect(dispatch).not.toHaveBeenCalled();
    },
  );

  it("blocks missing database", async () => {
    const { env, dispatch } = fixture();

    delete env.DB;

    expect(await runCaptureRelayTick(env, dispatch)).toEqual({
      code: "SKIPPED",
      reason: "DATABASE_UNAVAILABLE",
    });

    expect(dispatch).not.toHaveBeenCalled();
  });

  it("allows explicitly configured production", () => {
    const { env } = fixture();

    expect(checkCaptureRelayFence(env)).toEqual({
      allowed: true,
    });
  });

  it("bounds the execution to five jobs", async () => {
    const { env, dispatch } = fixture();

    const result = await runCaptureRelayTick(env, dispatch);

    expect(result.code).toBe("OK");

    expect(dispatch).toHaveBeenCalledExactlyOnceWith(env, 5);
  });

  it("sanitizes dispatcher failures", async () => {
    const { env, dispatch } = fixture();

    dispatch.mockRejectedValueOnce(Error("sensitive upstream response"));

    expect(await runCaptureRelayTick(env, dispatch)).toEqual({
      code: "DISPATCH_FAILED",
    });
  });

  it("does not touch real dependencies when disabled", async () => {
    const { env, fetch, prepare } = fixture();

    env.CAPTURE_RELAY_CONSUMER = "disabled";

    const result = await runCaptureRelayTick(env);

    expect(result.code).toBe("SKIPPED");
    expect(fetch).not.toHaveBeenCalled();
    expect(prepare).not.toHaveBeenCalled();
  });
});
