import { describe, expect, it, vi } from "vitest";

import { createCaptureRelayClient } from "../src/capture-relay-client";

import { createCaptureRelayDispatcher } from "../src/capture-relay-dispatcher";

import type { CaptureRelayJob } from "../src/capture-relay-repository";

import { classifyRelayFailure } from "../src/capture-relay-errors";

const id = crypto.randomUUID();
const otherId = crypto.randomUUID();

const input = {
  tweetId: "123456",
  destination: "-100123:42",
};

const remote = {
  id,
  url: "https://x.com/i/status/123456",
  destination: input.destination,
  status: "queued",
  sentAt: null,
};

function setup(payload: unknown, status = 200, raw = false) {
  const fetch = vi.fn(
    async (_request: Request) =>
      new Response(raw ? String(payload) : JSON.stringify(payload), {
        status,
        headers: {
          "Content-Type": "application/json",
        },
      }),
  );

  const client = createCaptureRelayClient(
    { fetch } as unknown as Fetcher,
    "fixture-token",
  );

  return { client, fetch };
}

describe("capture relay remote integrity / 1", () => {
  it("recognizes an explicitly missing remote job", async () => {
    const { client, fetch } = setup({
      ok: true,
      jobs: [],
      missing: [id],
    });

    await expect(client.status(input, id)).rejects.toMatchObject({
      code: "RELAY_JOB_MISSING",
    });

    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    { jobs: [], missing: [] },
    { jobs: [], missing: [otherId] },
    { jobs: [], missing: [id, id] },
    { jobs: [remote], missing: [id] },
    { jobs: [remote, remote], missing: [] },
    { jobs: [{ ...remote, id: otherId }], missing: [] },
    { jobs: [{ ...remote, destination: "-999" }], missing: [] },
    { jobs: [{ ...remote, status: "sent" }], missing: [] },
    { jobs: [], missing: ["invalid"] },
  ])("quarantines inconsistent status response", async (value) => {
    const { client } = setup({
      ok: true,
      ...value,
    });

    await expect(client.status(input, id)).rejects.toMatchObject({
      code: "RELAY_CONTRACT_INVALID",
    });
  });

  it("quarantines malformed JSON", async () => {
    const { client } = setup("{invalid", 200, true);

    await expect(client.status(input, id)).rejects.toMatchObject({
      code: "RELAY_CONTRACT_INVALID",
    });
  });

  it("rejects invalid local input before fetch", async () => {
    const { client, fetch } = setup({});

    await expect(
      client.submit({
        ...input,
        destination: "@unresolved",
      }),
    ).rejects.toMatchObject({
      code: "RELAY_INPUT_INVALID",
    });

    expect(fetch).not.toHaveBeenCalled();
  });

  it("quarantines corrupt persisted remote IDs", async () => {
    const { client, fetch } = setup({});

    await expect(client.status(input, "invalid")).rejects.toMatchObject({
      code: "RELAY_CONTRACT_INVALID",
    });

    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("capture relay remote integrity / 2", () => {
  it("preserves transport retry semantics", async () => {
    const fetch = vi.fn(async () => {
      throw new DOMException("fixture timeout", "TimeoutError");
    });

    const client = createCaptureRelayClient(
      { fetch } as unknown as Fetcher,
      "fixture-token",
    );

    try {
      await client.status(input, id);
      throw new Error("EXPECTED_FAILURE");
    } catch (error) {
      expect(classifyRelayFailure(error)).toMatchObject({
        code: "RELAY_UNAVAILABLE",
        disposition: "retry",
      });
    }

    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("routes real client missing response into quarantine", async () => {
    const { client, fetch } = setup({
      ok: true,
      jobs: [],
      missing: [id],
    });

    const job: CaptureRelayJob = {
      account_id: "100",
      tweet_id: input.tweetId,
      destination_id: input.destination,
      relay_job_id: id,
      relay_status: "queued",
      lease_token: crypto.randomUUID(),
      attempts: 1,
    };

    const persistFailure = vi.fn(async () => true);
    const finish = vi.fn(async () => true);
    const defer = vi.fn(async () => true);

    const dispatcher = createCaptureRelayDispatcher(
      {
        claim: vi.fn(async () => job),
        finish,
        defer,
        persistFailure,
      },
      client,
    );

    const result = await dispatcher.run(5);

    expect(result.claimed).toBe(1);
    expect(result.uncertain).toBe(1);
    expect(result.submitted).toBe(0);

    expect(persistFailure).toHaveBeenCalledWith(
      job,
      expect.objectContaining({
        code: "RELAY_JOB_MISSING",
        disposition: "uncertain",
      }),
    );

    expect(finish).not.toHaveBeenCalled();
    expect(defer).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);

    expect(new URL(fetch.mock.calls[0]![0].url).pathname).toBe(
      "/relay/queue/status",
    );
  });
});
