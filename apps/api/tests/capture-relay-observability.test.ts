import { describe, expect, it, vi } from "vitest";
import { readCaptureRelayMetrics } from "../src/capture-relay-observability";

function database(results: unknown[]) {
  const all = vi.fn(async () => ({ results }));
  const bind = vi.fn(() => ({ all }));
  const prepare = vi.fn((_sql: string) => ({ bind }));

  return {
    db: { prepare } as unknown as D1Database,
    prepare,
    bind,
  };
}

describe("capture relay observability", () => {
  it("returns zero metrics for an empty account", async () => {
    const { db } = database([]);
    const result = await readCaptureRelayMetrics(db, "123", 1000);

    expect(result.total).toBe(0);
    expect(result.due).toBe(0);
    expect(result.oldestDueAt).toBeNull();
    expect(result.overdueMs).toBe(0);
    expect(result.counts).toEqual({
      pending: 0,
      sending: 0,
      sent: 0,
      failed: 0,
      uncertain: 0,
    });
  });

  it("aggregates queue states without counting acceptance as sent", async () => {
    const { db, bind } = database([
      {
        state: "sending",
        total: 4,
        due: 2,
        leased: 1,
        expired: 1,
        oldest_due_at: 700,
        transport_failures: 3,
      },
      {
        state: "sent",
        total: 8,
        due: 0,
        leased: 0,
        expired: 0,
        oldest_due_at: null,
        transport_failures: 0,
      },
      {
        state: "pending",
        total: 2,
        due: 1,
        leased: 0,
        expired: 0,
        oldest_due_at: 500,
        transport_failures: 0,
      },
    ]);

    const result = await readCaptureRelayMetrics(db, "123", 1000);

    expect(result.total).toBe(14);
    expect(result.counts.sent).toBe(8);
    expect(result.due).toBe(3);
    expect(result.leased).toBe(1);
    expect(result.expired).toBe(1);
    expect(result.transportFailures).toBe(3);
    expect(result.oldestDueAt).toBe(500);
    expect(result.overdueMs).toBe(500);
    expect(bind).toHaveBeenCalledWith(1000, "123");
  });

  it("rejects invalid accounts before accessing D1", async () => {
    const { db, prepare } = database([]);

    await expect(readCaptureRelayMetrics(db, "invalid")).rejects.toThrow(
      "INVALID_ACCOUNT_ID",
    );

    expect(prepare).not.toHaveBeenCalled();
  });

  it("uses only read operations", async () => {
    const { db, prepare } = database([]);

    await readCaptureRelayMetrics(db, "123");

    const sql = String(prepare.mock.calls[0]?.[0] ?? "");

    expect(sql.trim()).toMatch(/^SELECT/i);
    expect(sql).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/i);
  });
});
