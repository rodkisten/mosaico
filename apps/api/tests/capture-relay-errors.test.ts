import { describe, expect, it } from "vitest";

import {
  CaptureRelayError,
  classifyRelayFailure,
  parseRelayRetryAfter,
  relayHttpError,
} from "../src/capture-relay-errors";

describe("capture relay failure policy", () => {
  it.each([401, 403])("stops dispatch on HTTP %s", (status) => {
    expect(classifyRelayFailure(relayHttpError(status))).toEqual({
      code: "RELAY_AUTH_FAILED",
      disposition: "retry",
      stopTick: true,
      minimumDelayMs: 900_000,
    });
  });

  it("stops dispatch on rate limit", () => {
    expect(classifyRelayFailure(relayHttpError(429, "120"))).toEqual({
      code: "RELAY_RATE_LIMITED",
      disposition: "retry",
      stopTick: true,
      minimumDelayMs: 120_000,
    });
  });

  it.each([408, 500, 502, 503, 504])("retries transient HTTP %s", (status) => {
    const policy = classifyRelayFailure(relayHttpError(status));

    expect(policy.disposition).toBe("retry");
    expect(policy.stopTick).toBe(false);
  });

  it.each([301, 400, 404, 409, 422])(
    "does not assume HTTP %s proves no delivery",
    (status) => {
      const policy = classifyRelayFailure(relayHttpError(status));

      expect(policy.disposition).toBe("uncertain");
      expect(policy.stopTick).toBe(true);
    },
  );

  it("classifies locally invalid input", () => {
    expect(
      classifyRelayFailure(new CaptureRelayError("RELAY_INPUT_INVALID"))
        .disposition,
    ).toBe("failed");
  });

  it("quarantines missing remote jobs", () => {
    expect(
      classifyRelayFailure(new CaptureRelayError("RELAY_JOB_MISSING"))
        .disposition,
    ).toBe("uncertain");
  });

  it("does not expose arbitrary error messages", () => {
    const policy = classifyRelayFailure(Error("private upstream response"));

    expect(policy.code).toBe("RELAY_UNAVAILABLE");

    expect(JSON.stringify(policy)).not.toContain("private");
  });

  it.each([null, "", "invalid", "-1"])(
    "uses safe fallback for Retry-After %s",
    (value) => {
      expect(parseRelayRetryAfter(value)).toBe(60_000);
    },
  );

  it("supports HTTP date", () => {
    const now = Date.UTC(2026, 0, 1);

    expect(
      parseRelayRetryAfter(new Date(now + 120_000).toUTCString(), now),
    ).toBe(120_000);
  });

  it("caps excessive cooldown", () => {
    expect(parseRelayRetryAfter("999999999")).toBe(86_400_000);
  });

  it("enforces minimum cooldown", () => {
    expect(parseRelayRetryAfter("1")).toBe(60_000);
  });

  it("handles non-finite typed cooldown", () => {
    expect(
      classifyRelayFailure(
        new CaptureRelayError("RELAY_RATE_LIMITED", Number.NaN),
      ).minimumDelayMs,
    ).toBe(60_000);
  });
});
