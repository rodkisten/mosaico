import { describe, expect, it, vi } from "vitest";
import {
  captureClaimResponse,
  pendingClassificationAvailable,
} from "../src/capture-capabilities";

function database(success: boolean) {
  const all = vi.fn().mockResolvedValue({ success });
  const prepare = vi.fn().mockReturnValue({ all });

  return {
    db: { prepare } as unknown as D1Database,
    all,
    prepare,
  };
}

describe("pending classification capability", () => {
  it("advertises support with available schema", async () => {
    const { db } = database(true);

    expect(await pendingClassificationAvailable(db)).toBe(true);
  });

  it("fails closed on unsuccessful queries", async () => {
    const { db } = database(false);

    expect(await pendingClassificationAvailable(db)).toBe(false);
  });

  it("fails closed on missing migration", async () => {
    const { db, all } = database(true);

    all.mockRejectedValue(new Error("no such column: classification"));

    expect(await pendingClassificationAvailable(db)).toBe(false);
  });

  it("preserves legacy fields and other capabilities", async () => {
    const { db } = database(true);

    expect(
      await captureClaimResponse(
        db,
        {
          cursor: null,
          kind: "likes",
          capabilities: { existing: true },
        },
        "lease",
      ),
    ).toEqual({
      cursor: null,
      kind: "likes",
      leaseToken: "lease",
      capabilities: {
        existing: true,
        pendingClassification: true,
      },
    });
  });

  it("removes stale capability without schema support", async () => {
    const { db } = database(false);

    expect(
      await captureClaimResponse(
        db,
        {
          capabilities: {
            existing: true,
            pendingClassification: true,
          },
        },
        "lease",
      ),
    ).toEqual({
      leaseToken: "lease",
      capabilities: { existing: true },
    });
  });
});
