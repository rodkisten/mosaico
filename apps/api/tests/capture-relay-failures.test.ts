import { describe, expect, it, vi } from "vitest";

import {
  persistCaptureRelayFailure,
  resolveFailureTransition,
} from "../src/capture-relay-failures";

import {
  CaptureRelayError,
  classifyRelayFailure,
} from "../src/capture-relay-errors";

import { createCaptureRelayDispatcher } from "../src/capture-relay-dispatcher";

import type { CaptureRelayJob } from "../src/capture-relay-repository";

const NOW = 1_800_000_000_000;

const REMOTE_ID = "11111111-1111-4111-8111-111111111111";

function job(overrides: Partial<CaptureRelayJob> = {}): CaptureRelayJob {
  return {
    account_id: "100",
    tweet_id: "123456",
    destination_id: "-100123:42",
    relay_job_id: null,
    relay_status: null,
    lease_token: "fixture-lease",
    attempts: 1,
    ...overrides,
  };
}

function policy(
  code: ConstructorParameters<typeof CaptureRelayError>[0],
  delay?: number,
) {
  return classifyRelayFailure(new CaptureRelayError(code, delay));
}

describe("durable relay failure transitions / 1", () => {
  it("persists rate limit cooldown", () => {
    expect(
      resolveFailureTransition(
        job(),
        policy("RELAY_RATE_LIMITED", 120_000),
        NOW,
      ),
    ).toEqual({
      state: "sending",
      nextAttemptAt: NOW + 120_000,
      error: "RELAY_RATE_LIMITED",
    });
  });

  it("persists authentication cooldown", () => {
    expect(
      resolveFailureTransition(job(), policy("RELAY_AUTH_FAILED"), NOW)
        .nextAttemptAt,
    ).toBe(NOW + 900_000);
  });

  it("does not shorten existing backoff", () => {
    expect(
      resolveFailureTransition(
        job({ attempts: 6 }),
        policy("RELAY_RATE_LIMITED", 60_000),
        NOW,
      ).nextAttemptAt,
    ).toBe(NOW + 900_000);
  });

  it("fails invalid unsent input", () => {
    expect(
      resolveFailureTransition(job(), policy("RELAY_INPUT_INVALID"), NOW).state,
    ).toBe("failed");
  });

  it("quarantines invalid input with remote identity", () => {
    expect(
      resolveFailureTransition(
        job({ relay_job_id: REMOTE_ID }),
        policy("RELAY_INPUT_INVALID"),
        NOW,
      ).state,
    ).toBe("uncertain");
  });

  it.each(["RELAY_JOB_MISSING", "RELAY_CONTRACT_INVALID"] as const)(
    "quarantines %s",
    (code) => {
      expect(resolveFailureTransition(job(), policy(code), NOW).state).toBe(
        "uncertain",
      );
    },
  );
});

describe("durable relay failure transitions / 2", () => {
  it("binds durable failure and identity fence", async () => {
    const run = vi.fn(async () => ({
      meta: { changes: 1 },
    }));

    const bind = vi.fn(() => ({ run }));
    const prepare = vi.fn(() => ({ bind }));

    const db = {
      prepare,
    } as unknown as D1Database;

    expect(
      await persistCaptureRelayFailure(
        db,
        job({ relay_job_id: REMOTE_ID }),
        policy("RELAY_JOB_MISSING"),
        NOW,
      ),
    ).toBe(true);

    expect(bind).toHaveBeenCalledWith(
      "uncertain",
      NOW,
      NOW,
      "RELAY_JOB_MISSING",
      "100",
      "123456",
      "-100123:42",
      "fixture-lease",
      REMOTE_ID,
    );
  });

  it("reports lost lease without success", async () => {
    const db = {
      prepare: () => ({
        bind: () => ({
          run: async () => ({
            meta: { changes: 0 },
          }),
        }),
      }),
    } as unknown as D1Database;

    expect(
      await persistCaptureRelayFailure(
        db,
        job(),
        policy("RELAY_AUTH_FAILED"),
        NOW,
      ),
    ).toBe(false);
  });
});

describe("durable relay failure transitions / 3", () => {
  it("stops tick after durable rate limit", async () => {
    const claim = vi.fn(async () => job());

    const persistFailure = vi.fn(async () => true);

    const defer = vi.fn(async () => true);

    const submit = vi.fn(async () => {
      throw new CaptureRelayError("RELAY_RATE_LIMITED", 120_000);
    });

    const dispatcher = createCaptureRelayDispatcher(
      {
        claim,
        finish: vi.fn(async () => true),
        defer,
        persistFailure,
      },
      {
        submit,
        status: vi.fn(),
      },
    );

    const result = await dispatcher.run(5);

    expect(result.claimed).toBe(1);
    expect(result.deferred).toBe(1);
    expect(claim).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(persistFailure).toHaveBeenCalledTimes(1);
    expect(defer).not.toHaveBeenCalled();
  });

  it("does not resubmit missing remote jobs", async () => {
    const claim = vi.fn(async () => job({ relay_job_id: REMOTE_ID }));

    const submit = vi.fn();

    const status = vi.fn(async () => {
      throw new CaptureRelayError("RELAY_JOB_MISSING");
    });

    const dispatcher = createCaptureRelayDispatcher(
      {
        claim,
        finish: vi.fn(async () => true),
        defer: vi.fn(async () => true),
        persistFailure: vi.fn(async () => true),
      },
      { submit, status },
    );

    const result = await dispatcher.run(5);

    expect(result.claimed).toBe(1);
    expect(result.uncertain).toBe(1);
    expect(status).toHaveBeenCalledTimes(1);
    expect(submit).not.toHaveBeenCalled();
  });
});
