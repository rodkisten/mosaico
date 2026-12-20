import { describe, expect, it } from "vitest";
import { getCooldownUntil, observeRateLimit } from "./headers";

const now = 1_800_000_000_000;

function observe(values: Record<string, string>, status = 200) {
  return observeRateLimit(new Headers(values), status, now);
}

describe("X rate limit observations", () => {
  it("normalizes reset seconds into milliseconds", () => {
    expect(
      observe({
        "x-rate-limit-limit": "100",
        "x-rate-limit-remaining": "42",
        "x-rate-limit-reset": "1800000060",
      }),
    ).toEqual({
      limit: 100,
      remaining: 42,
      resetAt: now + 60_000,
      retryAt: null,
      status: 200,
      observedAt: now,
    });
  });

  it("does not invent a budget from missing or malformed headers", () => {
    const result = observe({
      "x-rate-limit-limit": "-1",
      "x-rate-limit-remaining": "1.5",
      "x-rate-limit-reset": "invalid",
    });
    expect(result.limit).toBeNull();
    expect(result.remaining).toBeNull();
    expect(result.resetAt).toBeNull();
    expect(getCooldownUntil(result)).toBeNull();
  });

  it("honors the later of reset and retry-after", () => {
    const result = observe(
      {
        "x-rate-limit-reset": "1800000060",
        "retry-after": "120",
      },
      429,
    );
    expect(getCooldownUntil(result)).toBe(now + 120_000);
  });

  it("accepts an HTTP date in retry-after", () => {
    const result = observe(
      { "retry-after": new Date(now + 90_000).toUTCString() },
      429,
    );
    expect(getCooldownUntil(result)).toBe(now + 90_000);
  });

  it("pauses on zero remaining even after a successful response", () => {
    const result = observe({
      "x-rate-limit-remaining": "0",
      "x-rate-limit-reset": "1800000030",
    });
    expect(getCooldownUntil(result)).toBe(now + 30_000);
  });

  it("uses a configurable fallback for missing or expired deadlines", () => {
    const result = observe(
      { "x-rate-limit-reset": "1799999999" },
      429,
    );
    expect(getCooldownUntil(result, 120_000)).toBe(now + 120_000);
  });
});
