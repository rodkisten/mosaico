import { describe, expect, it, vi } from "vitest";
import { readCaptureRelayCircuit } from "../src/capture-relay-observability";

function database(row: unknown) {
  const first = vi.fn(async () => row);
  const prepare = vi.fn((_sql: string) => ({ first }));

  return {
    db: { prepare } as unknown as D1Database,
    prepare,
  };
}

const circuit = {
  state: "open",
  consecutive_failures: 3,
  open_until: 5000,
  last_error: "RELAY_UNAVAILABLE",
  lease_until: null,
  updated_at: 1000,
};

describe("capture relay circuit diagnostics", () => {
  it("reports remaining cooldown", async () => {
    const { db } = database(circuit);

    expect(await readCaptureRelayCircuit(db, 2000)).toMatchObject({
      available: true,
      state: "open",
      cooldownMs: 3000,
      consecutiveFailures: 3,
      probeEligible: false,
      leaseActive: false,
    });
  });

  it("reports an eligible recovery probe", async () => {
    const { db } = database(circuit);

    expect(await readCaptureRelayCircuit(db, 5000)).toMatchObject({
      cooldownMs: 0,
      probeEligible: true,
    });
  });

  it("does not advertise an already leased probe", async () => {
    const { db } = database({
      ...circuit,
      state: "half-open",
      lease_until: 9000,
    });

    expect(await readCaptureRelayCircuit(db, 6000)).toMatchObject({
      leaseActive: true,
      probeEligible: false,
    });
  });

  it("reports missing circuit state explicitly", async () => {
    const { db } = database(null);

    expect(await readCaptureRelayCircuit(db, 1000)).toEqual({
      available: false,
      observedAt: 1000,
    });
  });

  it("does not disclose unknown error content", async () => {
    const { db } = database({
      ...circuit,
      last_error: "unexpected private content",
      lease_token: "private-token",
    });

    const result = await readCaptureRelayCircuit(db);

    expect(result).toMatchObject({
      lastError: "UNKNOWN",
    });

    expect(JSON.stringify(result)).not.toContain("private");
  });

  it("does not select lease credentials or mutate state", async () => {
    const { db, prepare } = database(circuit);

    await readCaptureRelayCircuit(db);

    const sql = prepare.mock.calls[0]?.[0] ?? "";

    expect(sql.trim()).toMatch(/^SELECT/i);
    expect(sql).not.toContain("lease_token");
    expect(sql).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/i);
  });
});
