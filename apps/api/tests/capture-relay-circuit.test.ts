import { describe, expect, it, vi } from "vitest";

import { circuitFailureDelay } from "../src/capture-relay-circuit";

import {
  CaptureRelayError,
  classifyRelayFailure,
} from "../src/capture-relay-errors";

import { createCaptureRelayDispatcher } from "../src/capture-relay-dispatcher";

import type { CaptureRelayJob } from "../src/capture-relay-repository";

const policy = (
  code: ConstructorParameters<typeof CaptureRelayError>[0],
  delay?: number,
) => classifyRelayFailure(new CaptureRelayError(code, delay));

describe("relay circuit policy", () => {
  it("opens immediately on authentication failure", () => {
    expect(circuitFailureDelay(policy("RELAY_AUTH_FAILED"), 1)).toBe(900_000);
  });

  it("honors retry-after", () => {
    expect(circuitFailureDelay(policy("RELAY_RATE_LIMITED", 180_000), 1)).toBe(
      180_000,
    );
  });

  it("opens after three transport failures", () => {
    const unavailable = policy("RELAY_UNAVAILABLE");

    expect(circuitFailureDelay(unavailable, 1)).toBe(0);
    expect(circuitFailureDelay(unavailable, 2)).toBe(0);
    expect(circuitFailureDelay(unavailable, 3)).toBe(300_000);
  });

  it("reopens immediately after failed probe", () => {
    expect(circuitFailureDelay(policy("RELAY_UNAVAILABLE"), 1, true)).toBe(
      300_000,
    );
  });

  it("opens on invalid contract", () => {
    expect(circuitFailureDelay(policy("RELAY_CONTRACT_INVALID"), 1)).toBe(
      900_000,
    );
  });

  it.each(["RELAY_INPUT_INVALID", "RELAY_JOB_MISSING"] as const)(
    "isolates %s",
    (code) => {
      expect(circuitFailureDelay(policy(code), 100)).toBe(0);
    },
  );
});

function fixture() {
  const job: CaptureRelayJob = {
    account_id: "1",
    tweet_id: "123",
    destination_id: "-100123",
    relay_job_id: null,
    relay_status: null,
    lease_token: crypto.randomUUID(),
    attempts: 1,
  };

  const store = {
    claim: vi.fn(async () => job),
    finish: vi.fn(async () => true),
    defer: vi.fn(async () => true),
    persistFailure: vi.fn(async () => true),
  };

  const submit = vi.fn(async () => ({
    id: crypto.randomUUID(),
    status: "queued" as const,
  }));

  const relay = {
    submit,
    status: submit,
  };

  const guard = {
    beforeClaim: vi.fn(async () => true),
    onFailure: vi.fn(async () => true),
    onSuccess: vi.fn(async () => true),
  };

  return { store, relay, guard };
}

describe("relay circuit dispatcher integration", () => {
  it("does not claim when circuit is blocked", async () => {
    const { store, relay, guard } = fixture();

    guard.beforeClaim.mockResolvedValue(false);

    const result = await createCaptureRelayDispatcher(store, relay, guard).run(
      5,
    );

    expect(result.claimed).toBe(0);
    expect(store.claim).not.toHaveBeenCalled();
    expect(relay.submit).not.toHaveBeenCalled();
  });

  it("stops after circuit opens", async () => {
    const { store, relay, guard } = fixture();

    relay.submit.mockRejectedValue(new CaptureRelayError("RELAY_UNAVAILABLE"));

    guard.onFailure.mockResolvedValue(false);

    const result = await createCaptureRelayDispatcher(store, relay, guard).run(
      5,
    );

    expect(result.claimed).toBe(1);
    expect(store.persistFailure).toHaveBeenCalledTimes(1);
    expect(relay.submit).toHaveBeenCalledTimes(1);
  });

  it("checks circuit before each claim and remote operation", async () => {
    const { store, relay, guard } = fixture();

    guard.beforeClaim
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true)
      .mockResolvedValue(false);

    const result = await createCaptureRelayDispatcher(store, relay, guard).run(
      5,
    );

    expect(result.claimed).toBe(1);
    expect(store.claim).toHaveBeenCalledTimes(1);
    expect(guard.beforeClaim).toHaveBeenCalledTimes(3);
    expect(relay.submit).toHaveBeenCalledTimes(1);
    expect(guard.onSuccess).toHaveBeenCalledTimes(1);
  });

  it("blocks remote operations when the circuit closes admission after claim", async () => {
    const { store, relay, guard } = fixture();

    guard.beforeClaim.mockResolvedValueOnce(true).mockResolvedValue(false);

    const result = await createCaptureRelayDispatcher(store, relay, guard).run(
      5,
    );

    expect(result.claimed).toBe(1);
    expect(result.submitted).toBe(0);
    expect(result.reconciled).toBe(0);
    expect(store.claim).toHaveBeenCalledTimes(1);
    expect(guard.beforeClaim).toHaveBeenCalledTimes(2);
    expect(relay.submit).not.toHaveBeenCalled();
    expect(relay.status).not.toHaveBeenCalled();
    expect(store.finish).not.toHaveBeenCalled();
    expect(store.persistFailure).not.toHaveBeenCalled();
    expect(store.defer).not.toHaveBeenCalled();
    expect(guard.onSuccess).not.toHaveBeenCalled();
    expect(guard.onFailure).not.toHaveBeenCalled();
  });

  it("stops when successful persistence loses its lease", async () => {
    const { store, relay, guard } = fixture();

    store.finish.mockResolvedValue(false);

    const result = await createCaptureRelayDispatcher(store, relay, guard).run(
      5,
    );

    expect(result.claimed).toBe(1);
    expect(result.leaseLost).toBe(1);
  });
});
