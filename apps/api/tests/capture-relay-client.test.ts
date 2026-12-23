import { CaptureRelayError } from "../src/capture-relay-errors";
import { describe, expect, it, vi } from "vitest";
import { createCaptureRelayClient } from "../src/capture-relay-client";

const id = crypto.randomUUID();

const input = {
  tweetId: "123456",
  destination: "-100123:42",
};

const job = {
  id,
  url: "https://x.com/i/status/123456",
  destination: input.destination,
  status: "queued",
  sentAt: null,
};

function setup(payload: unknown, status = 202) {
  const fetch = vi.fn(
    async (_request: Request) =>
      new Response(JSON.stringify(payload), {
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

function accepted(value: unknown = job) {
  return {
    ok: true,
    accepted: true,
    destination: input.destination,
    jobs: [value],
  };
}

describe("capture relay client / 1", () => {
  it("submits without claiming delivery", async () => {
    const { client, fetch } = setup(accepted());

    expect(await client.submit(input)).toEqual({
      id,
      status: "queued",
    });

    const request = fetch.mock.calls[0]![0];

    expect(new URL(request.url).pathname).toBe("/relay/queue");

    expect(await request.json()).toEqual({
      destination: input.destination,
      items: [
        {
          url: "https://x.com/i/status/123456",
          action: "manual",
        },
      ],
    });
  });

  it("polls without resubmitting", async () => {
    const { client, fetch } = setup(
      {
        ok: true,
        jobs: [job],
        missing: [],
      },
      200,
    );

    expect(await client.status(input, id)).toEqual({
      id,
      status: "queued",
    });

    expect(new URL(fetch.mock.calls[0]![0].url).pathname).toBe(
      "/relay/queue/status",
    );

    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    { ...job, url: "https://x.com/i/status/999" },
    { ...job, url: "https://example.com/i/status/123456" },
    { ...job, destination: "-999" },
    { ...job, status: "sent" },
    { ...job, status: "invalid" },
    { ...job, id: "invalid" },
  ])("rejects inconsistent jobs", async (value) => {
    const { client } = setup(accepted(value));

    await expect(client.submit(input)).rejects.toMatchObject({
      code: "RELAY_CONTRACT_INVALID",
    });
  });

  it("accepts explicit sent confirmation", async () => {
    const { client } = setup(
      accepted({
        ...job,
        status: "sent",
        sentAt: 1700000000,
      }),
    );

    expect((await client.submit(input)).status).toBe("sent");
  });
});

describe("capture relay client / 2", () => {
  it("rejects missing jobs", async () => {
    const { client } = setup(
      {
        ok: true,
        jobs: [],
        missing: [id],
      },
      200,
    );

    await expect(client.status(input, id)).rejects.toMatchObject({
      code: "RELAY_JOB_MISSING",
    });
  });

  it.each([301, 401, 403, 429, 500, 503])("rejects HTTP %s", async (status) => {
    const { client } = setup({}, status);

    const expectedCodes: Record<number, string> = {
      301: "RELAY_CONTRACT_INVALID",
      401: "RELAY_AUTH_FAILED",
      403: "RELAY_AUTH_FAILED",
      429: "RELAY_RATE_LIMITED",
      500: "RELAY_UNAVAILABLE",
      503: "RELAY_UNAVAILABLE",
    };

    expect(expectedCodes[status]).toBeDefined();

    const submission = client.submit(input);

    await expect(submission).rejects.toBeInstanceOf(CaptureRelayError);

    await expect(submission).rejects.toMatchObject({
      code: expectedCodes[status],
      message: expectedCodes[status],
    });
  });

  it("rejects oversized responses", async () => {
    const { client } = setup({
      ...accepted(),
      padding: "x".repeat(140000),
    });

    await expect(client.submit(input)).rejects.toMatchObject({
      code: "RELAY_CONTRACT_INVALID",
    });
  });

  it("rejects unresolved destinations", async () => {
    const { client, fetch } = setup(accepted());

    await expect(
      client.submit({
        ...input,
        destination: "@unresolved",
      }),
    ).rejects.toThrow();

    expect(fetch).not.toHaveBeenCalled();
  });
});
