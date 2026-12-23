import { describe, expect, it, vi } from "vitest";

import {
  MAX_RELAY_TRANSPORT_FAILURES,
  resolveFailureTransition,
} from "../src/capture-relay-failures";

import {
  CaptureRelayError,
  classifyRelayFailure,
} from "../src/capture-relay-errors";

import { handleCaptureRelaySchedule } from "../src/capture-relay-scheduled";

import type { CaptureRelayJob } from "../src/capture-relay-repository";

function job(overrides: Partial<CaptureRelayJob> = {}): CaptureRelayJob {
  return {
    account_id: "1",
    tweet_id: "123",
    destination_id: "-100123",
    relay_job_id: null,
    relay_status: null,
    lease_token: crypto.randomUUID(),
    attempts: 100,
    transport_failures: 0,
    ...overrides,
  };
}

const unavailable = classifyRelayFailure(
  new CaptureRelayError("RELAY_UNAVAILABLE"),
);

describe("relay retry budget", () => {
  it("does not confuse claims with failures", () => {
    expect(resolveFailureTransition(job(), unavailable).state).toBe("sending");
  });

  it("allows retries below the budget", () => {
    expect(
      resolveFailureTransition(
        job({
          transport_failures: MAX_RELAY_TRANSPORT_FAILURES - 2,
        }),
        unavailable,
      ).state,
    ).toBe("sending");
  });

  it("quarantines exhausted retries", () => {
    expect(
      resolveFailureTransition(
        job({
          transport_failures: MAX_RELAY_TRANSPORT_FAILURES - 1,
        }),
        unavailable,
      ),
    ).toMatchObject({
      state: "uncertain",
      error: "RELAY_RETRY_EXHAUSTED",
    });
  });

  it.each(["RELAY_RATE_LIMITED", "RELAY_AUTH_FAILED"] as const)(
    "does not exhaust retries on %s",
    (code) => {
      expect(
        resolveFailureTransition(
          job({ transport_failures: 11 }),
          classifyRelayFailure(new CaptureRelayError(code)),
        ).state,
      ).toBe("sending");
    },
  );
});

describe("protected relay cron", () => {
  it("ignores unrelated schedules", async () => {
    const execute = vi.fn();

    await expect(
      handleCaptureRelaySchedule("*/10 * * * *", {}, execute),
    ).resolves.toMatchObject({
      code: "SKIPPED",
      reason: "CRON_UNRECOGNIZED",
    });

    expect(execute).not.toHaveBeenCalled();
  });

  it.each([
    ["development", "enabled", "ENVIRONMENT_BLOCKED"],
    ["production", "disabled", "CONSUMER_DISABLED"],
  ])("fences %s with %s", async (environment, flag, reason) => {
    const fetch = vi.fn();

    const result = await handleCaptureRelaySchedule("* * * * *", {
      ENVIRONMENT: environment,
      CAPTURE_RELAY_CONSUMER: flag,
      RELAY: { fetch } as unknown as Fetcher,
    });

    expect(result).toMatchObject({
      code: "SKIPPED",
      reason,
    });

    expect(fetch).not.toHaveBeenCalled();
  });
});
