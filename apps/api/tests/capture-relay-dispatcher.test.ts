import { describe, expect, it, vi } from "vitest";

import { createCaptureRelayDispatcher } from "../src/capture-relay-dispatcher";

import type {
  CaptureRelayJob,
  RelayStatus,
} from "../src/capture-relay-repository";

import type { RelayResult } from "../src/capture-relay-client";

const id = crypto.randomUUID();

const job: CaptureRelayJob = {
  account_id: "100",
  tweet_id: "123456",
  destination_id: "-100123:42",
  relay_job_id: null,
  relay_status: null,
  lease_token: crypto.randomUUID(),
  attempts: 1,
};

function setup(item: CaptureRelayJob = job, status: RelayStatus = "queued") {
  const store = {
    claim: vi
      .fn<() => Promise<CaptureRelayJob | null>>()
      .mockResolvedValueOnce(item)
      .mockResolvedValue(null),

    finish: vi.fn(
      async (_job: CaptureRelayJob, _id: string, _status: RelayStatus) => true,
    ),

    defer: vi.fn(async (_job: CaptureRelayJob) => true),
  };

  const relay = {
    submit: vi
      .fn<() => Promise<RelayResult>>()
      .mockResolvedValue({ id, status }),

    status: vi
      .fn<() => Promise<RelayResult>>()
      .mockResolvedValue({ id, status }),
  };

  return {
    store,
    relay,
    dispatcher: createCaptureRelayDispatcher(store, relay),
  };
}

describe("capture relay dispatcher", () => {
  it("submits a new job without marking it sent", async () => {
    const { dispatcher, relay, store } = setup();

    const result = await dispatcher.run();

    expect(result.submitted).toBe(1);
    expect(result.sent).toBe(0);
    expect(relay.status).not.toHaveBeenCalled();

    expect(store.finish).toHaveBeenCalledWith(job, id, "queued");
  });

  it("reconciles a persisted job without submitting", async () => {
    const item = { ...job, relay_job_id: id };

    const { dispatcher, relay, store } = setup(item, "sent");

    const result = await dispatcher.run();

    expect(result.reconciled).toBe(1);
    expect(result.sent).toBe(1);
    expect(relay.submit).not.toHaveBeenCalled();

    expect(store.finish).toHaveBeenCalledWith(item, id, "sent");
  });

  it.each(["queued", "processing", "retry"] as const)(
    "does not mark %s as sent",
    async (status) => {
      const { dispatcher } = setup(job, status);

      expect((await dispatcher.run()).sent).toBe(0);
    },
  );

  it("preserves uncertain outcomes", async () => {
    const { dispatcher, store } = setup(job, "uncertain");

    expect((await dispatcher.run()).uncertain).toBe(1);

    expect(store.finish).toHaveBeenCalledWith(job, id, "uncertain");
  });

  it.each(["failed", "cancelled"] as const)(
    "records terminal %s outcomes",
    async (status) => {
      const { dispatcher } = setup(job, status);

      expect((await dispatcher.run()).failed).toBe(1);
    },
  );

  it("defers failed submissions", async () => {
    const { dispatcher, relay, store } = setup();

    relay.submit.mockRejectedValueOnce(Error("offline"));

    const result = await dispatcher.run();

    expect(result.deferred).toBe(1);
    expect(store.finish).not.toHaveBeenCalled();
    expect(store.defer).toHaveBeenCalledWith(job);
  });

  it("never resubmits after polling failure", async () => {
    const { dispatcher, relay } = setup({
      ...job,
      relay_job_id: id,
    });

    relay.status.mockRejectedValueOnce(Error("offline"));

    expect((await dispatcher.run()).deferred).toBe(1);
    expect(relay.submit).not.toHaveBeenCalled();
  });

  it("does not count stale lease results as sent", async () => {
    const { dispatcher, store } = setup(job, "sent");

    store.finish.mockResolvedValueOnce(false);

    const result = await dispatcher.run();

    expect(result.sent).toBe(0);
    expect(result.leaseLost).toBe(1);
  });

  it("does not retry immediately on persistence failure", async () => {
    const { dispatcher, relay, store } = setup();

    store.finish.mockRejectedValueOnce(Error("D1 offline"));

    await expect(dispatcher.run()).rejects.toThrow();

    expect(relay.submit).toHaveBeenCalledTimes(1);
    expect(store.defer).not.toHaveBeenCalled();
  });

  it("limits each execution", async () => {
    const { dispatcher, store } = setup();

    store.claim.mockResolvedValue(job);

    expect((await dispatcher.run(3)).claimed).toBe(3);
    expect(store.claim).toHaveBeenCalledTimes(3);
  });

  it("rejects invalid batch sizes", async () => {
    const { dispatcher, store } = setup();

    await expect(dispatcher.run(21)).rejects.toThrow();
    expect(store.claim).not.toHaveBeenCalled();
  });
});
