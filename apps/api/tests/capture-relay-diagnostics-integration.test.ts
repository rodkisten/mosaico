import { describe, expect, it } from "vitest";
import { fixture } from "./integration-fixture";
import { readCaptureRelayMetrics } from "../src/capture-relay-observability";
import { createDatabase } from "./sqlite-d1";

describe("capture relay diagnostics integration", () => {
  it("reads authenticated diagnostics from migrated SQLite", async () => {
    const { sqlite, request } = fixture();

    try {
      const response = await request("/captures/900/diagnostics");

      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");

      expect(await response.json()).toMatchObject({
        accountId: "900",
        queue: {
          total: 0,
          due: 0,
          counts: {
            pending: 0,
            sending: 0,
            sent: 0,
            failed: 0,
            uncertain: 0,
          },
        },
        circuit: {
          scope: "environment",
          available: true,
          state: "closed",
          consecutiveFailures: 0,
          leaseActive: false,
        },
      });
    } finally {
      sqlite.close();
    }
  });

  it("rejects invalid account identifiers", async () => {
    const { sqlite, request } = fixture();

    try {
      const response = await request("/captures/invalid/diagnostics");

      expect(response.status).toBe(400);
    } finally {
      sqlite.close();
    }
  });

  it("aggregates real SQL rows and isolates accounts", async () => {
    const { sqlite, database } = createDatabase();

    try {
      sqlite.exec(`
        INSERT INTO captured_tweets
          (account_id, tweet_id, first_seen_at, last_seen_at)
        VALUES
          ('900', '1001', 100, 100),
          ('900', '1002', 100, 100),
          ('901', '1003', 100, 100);

        INSERT INTO capture_delivery_outbox
          (
            account_id,
            tweet_id,
            destination_id,
            state,
            next_attempt_at,
            updated_at,
            transport_failures
          )
        VALUES
          ('900', '1001', '-1001', 'pending', 500, 100, 0),
          ('900', '1002', '-1001', 'sending', 700, 100, 3),
          ('901', '1003', '-1001', 'pending', 100, 100, 0);
      `);

      const result = await readCaptureRelayMetrics(database, "900", 1000);

      expect(result).toMatchObject({
        total: 2,
        due: 2,
        leased: 0,
        expired: 0,
        transportFailures: 3,
        oldestDueAt: 500,
        overdueMs: 500,
        counts: {
          pending: 1,
          sending: 1,
          sent: 0,
          failed: 0,
          uncertain: 0,
        },
      });

      const other = await readCaptureRelayMetrics(database, "901", 1000);

      expect(other.total).toBe(1);
      expect(other.oldestDueAt).toBe(100);
    } finally {
      sqlite.close();
    }
  });
});
