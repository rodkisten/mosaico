import assert from "node:assert/strict";
import { test } from "node:test";
import { summarizeUserActivity } from "./user-activity.ts";

const identity = {
  accountId: "100",
  authorId: "200",
};

function event(state, overrides = {}) {
  return {
    ...identity,
    publicationId: "300",
    streamId: "like",
    revision: 1,
    state,
    ...overrides,
  };
}

function summarize(events) {
  return summarizeUserActivity(identity, events);
}

test("empty authoritative input returns zero", () => {
  assert.deepEqual(summarize([]), {
    ...identity,
    saved: 0,
    sent: 0,
    pending: 0,
    failed: 0,
  });
});

test("likes and bookmarks count one publication", () => {
  const result = summarize([
    event("saved"),
    event("saved", { streamId: "bookmark" }),
  ]);

  assert.equal(result.saved, 1);
});

test("multiple destinations count one sent publication", () => {
  const result = summarize([
    event("sent", { streamId: "channel-a" }),
    event("sent", { streamId: "channel-b" }),
  ]);

  assert.equal(result.sent, 1);
});

test("duplicate events do not inflate totals", () => {
  const item = event("saved");

  assert.equal(summarize([item, item, item]).saved, 1);
});

test("different publications are counted independently", () => {
  const result = summarize([
    event("saved"),
    event("saved", { publicationId: "301" }),
  ]);

  assert.equal(result.saved, 2);
});

test("latest revision replaces an older failure", () => {
  const result = summarize([
    event("sent", { revision: 3 }),
    event("failed", { revision: 1 }),
    event("pending", { revision: 2 }),
  ]);

  assert.equal(result.sent, 1);
  assert.equal(result.failed, 0);
  assert.equal(result.pending, 0);
});

test("unlike removes the saved state", () => {
  const result = summarize([event("saved"), event("removed", { revision: 2 })]);

  assert.equal(result.saved, 0);
});

test("removing a like preserves an active bookmark", () => {
  const result = summarize([
    event("saved"),
    event("removed", { revision: 2 }),
    event("saved", { streamId: "bookmark" }),
  ]);

  assert.equal(result.saved, 1);
});

test("account and author scopes are isolated", () => {
  const result = summarize([
    event("saved", { accountId: "999" }),
    event("saved", { authorId: "999" }),
  ]);

  assert.equal(result.saved, 0);
});

test("sent and pending destinations may coexist", () => {
  const result = summarize([
    event("sent", { streamId: "channel-a" }),
    event("pending", { streamId: "channel-b" }),
  ]);

  assert.equal(result.sent, 1);
  assert.equal(result.pending, 1);
});

test("conflicting revisions are rejected", () => {
  assert.throws(
    () => summarize([event("sent"), event("failed")]),
    /Conflicting activity revision/,
  );
});

test("invalid numeric identity is rejected", () => {
  assert.throws(
    () => summarizeUserActivity({ accountId: "100", authorId: "username" }, []),
    /Invalid activity identity/,
  );
});

test("invalid publication identity is rejected", () => {
  assert.throws(
    () => summarize([event("saved", { publicationId: "" })]),
    /Invalid activity event/,
  );
});
