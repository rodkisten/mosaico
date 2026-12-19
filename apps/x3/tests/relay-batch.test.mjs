import test from "node:test";
import assert from "node:assert/strict";
import {
  selectRelayBatch,
  relayCheckPayload,
  relayBatchPayload,
  confirmedRelayIndexes,
} from "../src/relay-batch.ts";

const origin = "https://telegram.migos.club";

function row(id, patch = {}) {
  return {
    id: String(id),
    url: `https://x.com/user/status/${id}`,
    channel: "-100123",
    origin,
    nextAt: 0,
    ...patch,
  };
}

function result(index, channels) {
  return {
    index,
    valid: true,
    exists: true,
    requestedChannels: channels,
  };
}

test("limits batches to five tweets", () => {
  const rows = Array.from({ length: 12 }, (_, i) => row(i + 1));

  assert.equal(selectRelayBatch(rows, origin).length, 5);
});

test("never mixes destinations or origins", () => {
  const rows = [
    row(1),
    row(2, { channel: "-100456" }),
    row(3, { origin: "https://example.com" }),
    row(4),
  ];

  assert.deepEqual(
    selectRelayBatch(rows, origin).map((r) => r.id),
    ["1", "4"],
  );
});

test("excludes sent, uncertain and deferred rows", () => {
  const rows = [
    row(1, { sentAt: 1 }),
    row(2, { uncertain: true }),
    row(3, { nextAt: 1000 }),
    row(4),
  ];

  assert.deepEqual(
    selectRelayBatch(rows, origin, 100).map((r) => r.id),
    ["4"],
  );
});

test("deduplicates tweet identities within a batch", () => {
  const rows = [row(1), row(1, { id: "other-action" }), row(2)];

  assert.equal(selectRelayBatch(rows, origin).length, 2);
});

test("uses explicit default channel routing", () => {
  const payload = relayCheckPayload([row(1, { channel: "" })]);

  assert.deepEqual(payload.channels, []);
});

test("batch never forces resend or presentation changes", () => {
  const payload = relayBatchPayload([row(1)]);

  assert.equal(payload.force, false);
  assert.equal(payload.concurrency, 1);
  assert.equal(payload.includeThumbnail, false);
  assert.equal("metadata" in payload.items[0], false);
});

test("confirms only complete destination coverage", () => {
  const response = {
    results: [
      result(0, { a: { sent: true } }),
      result(1, {
        a: { sent: true },
        b: { sent: false },
      }),
      result(2, {}),
      result(3, {
        a: { sent: true },
        b: { sent: true },
      }),
    ],
  };

  assert.deepEqual([...confirmedRelayIndexes(response, 4)], [0, 3]);
});

test("does not trust top-level success", () => {
  assert.equal(confirmedRelayIndexes({ ok: true }, 1).size, 0);
});

test("rejects invalid and duplicate result indexes", () => {
  const channels = { a: { sent: true } };

  const response = {
    results: [
      result(0, channels),
      result(0, channels),
      result(99, channels),
      result(-1, channels),
    ],
  };

  assert.equal(confirmedRelayIndexes(response, 1).size, 0);
});

test("existing media is not evidence of delivery", () => {
  assert.equal(
    confirmedRelayIndexes(
      {
        results: [
          {
            index: 0,
            valid: true,
            exists: true,
          },
        ],
      },
      1,
    ).size,
    0,
  );
});
