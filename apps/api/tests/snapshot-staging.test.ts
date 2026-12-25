import { describe, expect, it } from "vitest";
import {
  parseStagingPage,
  stagingPageDigest,
} from "../src/security/snapshot-staging";

const fixture = {
  sequence: 0,
  cursor: null,
  nextCursor: "next",
  members: [{ id: "501", username: "fixture" }],
};

describe("snapshot staging", () => {
  it("accepts the initial page", () => {
    expect(parseStagingPage(fixture)).not.toBeNull();
  });

  it("accepts a terminal empty page", () => {
    expect(
      parseStagingPage({
        sequence: 1,
        cursor: "next",
        nextCursor: null,
        members: [],
      }),
    ).not.toBeNull();
  });

  it("rejects a cursor on the initial page", () => {
    expect(parseStagingPage({ ...fixture, cursor: "bad" })).toBeNull();
  });

  it("requires a cursor on subsequent pages", () => {
    expect(parseStagingPage({ ...fixture, sequence: 1 })).toBeNull();
  });

  it("rejects cursor loops", () => {
    expect(
      parseStagingPage({
        ...fixture,
        sequence: 1,
        cursor: "next",
      }),
    ).toBeNull();
  });

  it("rejects unbounded sequence numbers", () => {
    expect(parseStagingPage({ ...fixture, sequence: 400 })).toBeNull();
  });

  it("rejects oversized pages", () => {
    expect(
      parseStagingPage({
        ...fixture,
        members: Array.from({ length: 251 }, () => fixture.members[0]),
      }),
    ).toBeNull();
  });

  it("rejects account overrides", () => {
    expect(
      parseStagingPage({
        ...fixture,
        accountId: "200",
      }),
    ).toBeNull();
  });

  it("produces deterministic page digests", async () => {
    const page = parseStagingPage(fixture)!;

    expect(await stagingPageDigest(page)).toBe(await stagingPageDigest(page));

    expect(await stagingPageDigest(page)).toHaveLength(64);
  });

  it("includes cursor identity in the digest", async () => {
    const first = parseStagingPage(fixture)!;

    const second = parseStagingPage({
      ...fixture,
      nextCursor: "different",
    })!;

    expect(await stagingPageDigest(first)).not.toBe(
      await stagingPageDigest(second),
    );
  });
});
