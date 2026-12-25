import { describe, expect, it } from "vitest";
import {
  parseSnapshotPublication,
  MAX_SNAPSHOT_MEMBERS,
} from "../src/security/snapshot-publication";

const member = {
  id: "100",
  username: "fixture",
};

describe("private snapshot publication", () => {
  it("accepts a complete empty snapshot", () => {
    expect(
      parseSnapshotPublication({
        expectedRevision: 0,
        members: [],
      }),
    ).toEqual({
      expectedRevision: 0,
      payload: "[]",
      count: 0,
    });
  });

  it("preserves validated member identity", () => {
    const result = parseSnapshotPublication({
      expectedRevision: 3,
      members: [member],
    });

    expect(result?.count).toBe(1);
    expect(result?.expectedRevision).toBe(3);
    expect(JSON.parse(result!.payload)).toEqual([member]);
  });

  it("rejects duplicate members", () => {
    expect(
      parseSnapshotPublication({
        expectedRevision: 1,
        members: [member, member],
      }),
    ).toBeNull();
  });

  it("rejects malformed identities", () => {
    expect(
      parseSnapshotPublication({
        expectedRevision: 1,
        members: [{ ...member, id: "@fixture" }],
      }),
    ).toBeNull();
  });

  it("rejects account overrides", () => {
    expect(
      parseSnapshotPublication({
        expectedRevision: 1,
        accountId: "200",
        members: [member],
      }),
    ).toBeNull();
  });

  it("rejects invalid revisions", () => {
    for (const expectedRevision of [-1, 1.5, Number.MAX_SAFE_INTEGER]) {
      expect(
        parseSnapshotPublication({
          expectedRevision,
          members: [],
        }),
      ).toBeNull();
    }
  });

  it("rejects oversized member collections", () => {
    expect(
      parseSnapshotPublication({
        expectedRevision: 1,
        members: Array.from(
          { length: MAX_SNAPSHOT_MEMBERS + 1 },
          (_, index) => ({
            id: String(index + 1),
            username: "fixture",
          }),
        ),
      }),
    ).toBeNull();
  });

  it("rejects oversized encoded payloads", () => {
    expect(
      parseSnapshotPublication({
        expectedRevision: 1,
        members: Array.from({ length: 3000 }, (_, index) => ({
          id: String(index + 1),
          username: "fixture",
          name: "a".repeat(200),
        })),
      }),
    ).toBeNull();
  });
});
