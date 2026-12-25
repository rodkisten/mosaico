import assert from "node:assert/strict";
import test from "node:test";
import { summarizeActivity } from "./activity-summary.ts";

const snapshot = (captured, observedAt = 100) => ({
  observedAt,
  counts: {
    captured,
    saved: null,
    sent: captured,
    pending: captured,
    failed: 0,
    uncertain: 0,
  },
});

test("deduplicates author identities", () => {
  const result = summarizeActivity(["1", "1", "2"], {
    1: snapshot(4),
    2: snapshot(6),
  });

  assert.equal(result.authors, 2);
  assert.equal(result.observed, 2);
  assert.equal(result.counts.captured, 10);
  assert.equal(result.complete, true);
});

test("missing snapshots never become observed zero", () => {
  const result = summarizeActivity(["1", "2"], {
    1: snapshot(0),
  });

  assert.equal(result.observed, 1);
  assert.equal(result.missing, 1);
  assert.equal(result.complete, false);
  assert.equal(result.counts.captured, 0);
});

test("no evidence produces unavailable totals", () => {
  const result = summarizeActivity(["1"]);
  assert.equal(result.counts, undefined);
  assert.equal(result.complete, false);
});

test("unknown identities are excluded from counts", () => {
  const result = summarizeActivity(["1", undefined, "username"], {
    1: snapshot(2),
  });

  assert.equal(result.authors, 1);
  assert.equal(result.unidentified, 2);
  assert.equal(result.complete, false);
});

test("saved remains unavailable", () => {
  const result = summarizeActivity(["1"], { 1: snapshot(3) });

  assert.equal(result.counts.saved, null);
});

test("delivery states remain independent", () => {
  const result = summarizeActivity(["1"], { 1: snapshot(3) });

  assert.equal(result.counts.captured, 3);
  assert.equal(result.counts.sent, 3);
  assert.equal(result.counts.pending, 3);
});

test("empty selection has no evidence", () => {
  const result = summarizeActivity([]);
  assert.equal(result.authors, 0);
  assert.equal(result.counts, undefined);
});

test("unrequested snapshots are ignored", () => {
  const result = summarizeActivity(["1"], { 1: snapshot(2), 2: snapshot(999) });

  assert.equal(result.counts.captured, 2);
});

test("tracks oldest included observation", () => {
  const result = summarizeActivity(["1", "2"], {
    1: snapshot(2, 200),
    2: snapshot(3, 100),
  });

  assert.equal(result.oldest, 100);
});
