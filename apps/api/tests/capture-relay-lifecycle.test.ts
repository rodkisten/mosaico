import { ingestCapturePage } from "../src/smart-capture-repository";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDatabase } from "./sqlite-d1";
import {
  runCaptureRelayTick,
  type CaptureRelayEnvironment,
} from "../src/capture-relay-runtime";
import { readCaptureRelayMetrics } from "../src/capture-relay-observability";

const ACCOUNT = "900";
const TWEET = "1001";
const DESTINATION = "-1001";
const JOB = "a12d3e45-6789-4abc-8def-123456789abc";
const NOW = 1_800_000_000_000;

type RemoteStatus = "queued" | "processing" | "sent" | "uncertain" | "failed";

function remoteJob(status: RemoteStatus) {
  return {
    id: JOB,
    url: `https://x.com/i/status/${TWEET}`,
    destination: DESTINATION,
    status,
    sentAt: status === "sent" ? Date.now() : null,
  };
}

function accepted() {
  return Response.json(
    {
      ok: true,
      accepted: true,
      destination: DESTINATION,
      jobs: [remoteJob("queued")],
    },
    { status: 202 },
  );
}

function statusResponse(status: RemoteStatus) {
  return Response.json({
    ok: true,
    jobs: [remoteJob(status)],
    missing: [],
  });
}

function createIngestFixture(
  sqlite: ReturnType<typeof createDatabase>["sqlite"],
  database: ReturnType<typeof createDatabase>["database"],
) {
  return async function ingest(
    sourceId: string,
    kind: "likes" | "bookmarks" | "list",
  ) {
    const now = Date.now();
    const token = crypto.randomUUID();

    const columns = sqlite.prepare("PRAGMA table_info(capture_sources)").all();

    const values: Record<string, string | number | null> = {
      account_id: ACCOUNT,
      source_id: sourceId,
      kind,
      list_id: kind === "list" ? "123" : null,
      enabled: 1,
      interval_seconds: 300,
      filters_json: "{}",
      cursor: null,
      next_run_at: now,
      lease_token: token,
      lease_until: now + 120_000,
      created_at: now,
      updated_at: now,
    };

    const fields = columns
      .map((column) => String(column.name))
      .filter((name) => name in values);

    const placeholders = fields.map(() => "?").join(", ");

    sqlite
      .prepare(
        `INSERT INTO capture_sources
        (${fields.join(", ")})
       VALUES (${placeholders})
       ON CONFLICT(account_id, source_id)
       DO UPDATE SET
         lease_token = excluded.lease_token,
         lease_until = excluded.lease_until,
         next_run_at = excluded.next_run_at`,
      )
      .run(...fields.map((name) => values[name]));

    return ingestCapturePage(database, {
      accountId: ACCOUNT,
      sourceId,
      leaseToken: token,
      cursor: null,
      tweets: [
        { tweetId: TWEET, destinationId: DESTINATION },
        { tweetId: TWEET, destinationId: DESTINATION },
      ],
      now,
      nextRunAt: now + 300_000,
    });
  };
}

async function setup() {
  vi.spyOn(Date, "now").mockReturnValue(NOW);

  const { sqlite, database } = createDatabase();

  const ingest = createIngestFixture(sqlite, database);

  try {
    expect(await ingest("likes", "likes")).toEqual({
      recorded: 1,
      newDeliveries: 1,
    });
  } catch (error) {
    sqlite.close();
    throw error;
  }

  const transport = vi.fn(async (_request: Request): Promise<Response> => {
    throw new Error("UNEXPECTED_REMOTE_REQUEST");
  });

  const env: CaptureRelayEnvironment = {
    ENVIRONMENT: "production",
    CAPTURE_RELAY_CONSUMER: "enabled",
    RELAY_TOKEN: "local-fixture-token",
    RELAY: { fetch: transport } as unknown as Fetcher,
    DB: database,
  };

  function row() {
    return sqlite
      .prepare(`
      SELECT *
      FROM capture_delivery_outbox
      WHERE account_id = '900'
        AND tweet_id = '1001'
        AND destination_id = '-1001'
    `)
      .get()!;
  }

  function advanceToDue() {
    vi.mocked(Date.now).mockReturnValue(Number(row().next_attempt_at));
  }

  async function tick() {
    const result = await runCaptureRelayTick(env);

    expect(result.code).toBe("OK");

    if (result.code !== "OK") {
      throw new Error("TICK_FAILED");
    }

    return result.dispatch;
  }

  return {
    sqlite,
    database,
    transport,
    env,
    row,
    tick,
    advanceToDue,
    ingest,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("durable capture relay lifecycle / 1", () => {
  it("submits once, polls and confirms delivery", async () => {
    const f = await setup();

    try {
      f.transport.mockImplementationOnce(async (request) => {
        expect(new URL(request.url).pathname).toBe("/relay/queue");

        expect(await request.json()).toMatchObject({
          destination: DESTINATION,
          items: [
            {
              url: `https://x.com/i/status/${TWEET}`,
            },
          ],
        });

        return accepted();
      });

      expect(await f.tick()).toMatchObject({
        claimed: 1,
        submitted: 1,
        sent: 0,
      });

      expect(f.row()).toMatchObject({
        state: "sending",
        relay_job_id: JOB,
        relay_status: "queued",
        lease_token: null,
      });

      expect(await f.tick()).toMatchObject({
        claimed: 0,
      });

      expect(f.transport).toHaveBeenCalledTimes(1);

      f.advanceToDue();

      f.transport.mockImplementationOnce(async (request) => {
        expect(new URL(request.url).pathname).toBe("/relay/queue/status");

        expect(await request.json()).toEqual({
          ids: [JOB],
        });

        return statusResponse("processing");
      });

      expect(await f.tick()).toMatchObject({
        submitted: 0,
        reconciled: 1,
        sent: 0,
      });

      f.advanceToDue();

      f.transport.mockResolvedValueOnce(statusResponse("sent"));

      expect(await f.tick()).toMatchObject({
        submitted: 0,
        reconciled: 1,
        sent: 1,
      });

      expect(f.row()).toMatchObject({
        state: "sent",
        relay_job_id: JOB,
        relay_status: "sent",
        lease_token: null,
        transport_failures: 0,
      });

      vi.mocked(Date.now).mockReturnValue(Date.now() + 86_400_000);

      expect(await f.tick()).toMatchObject({
        claimed: 0,
      });

      expect(f.transport).toHaveBeenCalledTimes(3);

      expect(await readCaptureRelayMetrics(f.database, ACCOUNT)).toMatchObject({
        total: 1,
        due: 0,
        counts: {
          sent: 1,
          pending: 0,
          sending: 0,
        },
      });
    } finally {
      f.sqlite.close();
    }
  });
});

describe("durable capture relay lifecycle / 2", () => {
  it("persists transport failure and resets budget after recovery", async () => {
    const f = await setup();

    try {
      f.transport.mockRejectedValueOnce(new Error("SIMULATED_NETWORK_FAILURE"));

      expect(await f.tick()).toMatchObject({
        deferred: 1,
        sent: 0,
      });

      expect(f.row()).toMatchObject({
        state: "sending",
        transport_failures: 1,
        relay_job_id: null,
        last_error: "RELAY_UNAVAILABLE",
        lease_token: null,
      });

      expect(await f.tick()).toMatchObject({
        claimed: 0,
      });

      f.advanceToDue();

      f.transport.mockResolvedValueOnce(accepted());

      expect(await f.tick()).toMatchObject({
        submitted: 1,
        sent: 0,
      });

      expect(f.row()).toMatchObject({
        state: "sending",
        transport_failures: 0,
        relay_job_id: JOB,
        last_error: null,
      });
    } finally {
      f.sqlite.close();
    }
  });
});

describe("durable capture relay lifecycle / 3", () => {
  it("preserves remote identity when polling fails", async () => {
    const f = await setup();

    try {
      f.transport.mockResolvedValueOnce(accepted());

      await f.tick();
      f.advanceToDue();

      f.transport.mockRejectedValueOnce(new Error("SIMULATED_POLL_FAILURE"));

      expect(await f.tick()).toMatchObject({
        submitted: 0,
        deferred: 1,
      });

      expect(f.row()).toMatchObject({
        relay_job_id: JOB,
        transport_failures: 1,
      });

      f.advanceToDue();

      f.transport.mockImplementationOnce(async (request) => {
        expect(new URL(request.url).pathname).toBe("/relay/queue/status");

        return statusResponse("sent");
      });

      expect(await f.tick()).toMatchObject({
        submitted: 0,
        reconciled: 1,
        sent: 1,
      });

      expect(f.row()).toMatchObject({
        state: "sent",
        transport_failures: 0,
      });
    } finally {
      f.sqlite.close();
    }
  });

  it("quarantines an exhausted retry budget", async () => {
    const f = await setup();

    try {
      f.sqlite.exec(`
        UPDATE capture_delivery_outbox
        SET transport_failures = 11
      `);

      f.transport.mockRejectedValueOnce(new Error("SIMULATED_FINAL_FAILURE"));

      expect(await f.tick()).toMatchObject({
        uncertain: 1,
        sent: 0,
      });

      expect(f.row()).toMatchObject({
        state: "uncertain",
        transport_failures: 12,
        last_error: "RELAY_RETRY_EXHAUSTED",
        lease_token: null,
      });

      vi.mocked(Date.now).mockReturnValue(NOW + 86_400_000);

      expect(await f.tick()).toMatchObject({
        claimed: 0,
      });

      expect(f.transport).toHaveBeenCalledTimes(1);
    } finally {
      f.sqlite.close();
    }
  });
});

describe("durable capture relay lifecycle / 4", () => {
  it("blocks delivery when the consumer is disabled", async () => {
    const f = await setup();

    try {
      f.env.CAPTURE_RELAY_CONSUMER = "disabled";

      expect(await runCaptureRelayTick(f.env)).toEqual({
        code: "SKIPPED",
        reason: "CONSUMER_DISABLED",
      });

      expect(f.transport).not.toHaveBeenCalled();

      expect(f.row()).toMatchObject({
        state: "pending",
        attempts: 0,
        transport_failures: 0,
      });
    } finally {
      f.sqlite.close();
    }
  });
});

describe("capture ingestion and delivery integration", () => {
  it("deduplicates across sources before and after delivery", async () => {
    const f = await setup();

    try {
      expect(await f.ingest("bookmarks", "bookmarks")).toMatchObject({
        recorded: 1,
        newDeliveries: 0,
      });

      expect(await f.ingest("list:123", "list")).toMatchObject({
        recorded: 1,
        newDeliveries: 0,
      });

      const count = (table: string) =>
        Number(
          f.sqlite.prepare(`SELECT COUNT(*) AS total FROM ${table}`).get()
            ?.total,
        );

      expect(count("captured_tweets")).toBe(1);
      expect(count("captured_tweet_origins")).toBe(3);
      expect(count("capture_delivery_outbox")).toBe(1);

      f.transport.mockResolvedValueOnce(accepted());

      expect(await f.tick()).toMatchObject({
        submitted: 1,
        sent: 0,
      });

      f.advanceToDue();

      f.transport.mockResolvedValueOnce(statusResponse("sent"));

      expect(await f.tick()).toMatchObject({
        submitted: 0,
        reconciled: 1,
        sent: 1,
      });

      expect(await f.ingest("likes", "likes")).toMatchObject({
        recorded: 1,
        newDeliveries: 0,
      });

      expect(await f.ingest("bookmarks", "bookmarks")).toMatchObject({
        recorded: 1,
        newDeliveries: 0,
      });

      expect(await f.ingest("list:123", "list")).toMatchObject({
        recorded: 1,
        newDeliveries: 0,
      });

      expect(count("captured_tweets")).toBe(1);
      expect(count("captured_tweet_origins")).toBe(3);
      expect(count("capture_delivery_outbox")).toBe(1);

      expect(f.row()).toMatchObject({
        state: "sent",
        relay_job_id: JOB,
      });

      vi.mocked(Date.now).mockReturnValue(Date.now() + 86_400_000);

      expect(await f.tick()).toMatchObject({
        claimed: 0,
      });

      expect(f.transport).toHaveBeenCalledTimes(2);

      const integrity = f.sqlite.prepare("PRAGMA integrity_check").get();

      expect(integrity?.integrity_check).toBe("ok");

      expect(f.sqlite.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    } finally {
      f.sqlite.close();
    }
  });
});
