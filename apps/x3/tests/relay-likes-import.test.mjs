import test from "node:test";
import assert from "node:assert/strict";
import { importLikes, LIKES_PAGE_SIZE } from "../src/relay-likes-import.ts";
import { validRelayDestination } from "../src/relay-remote.ts";

const rows = (...ids) =>
  ids.map((id) => ({ id, url: "https://x.com/i/status/" + id }));
function fixture(pages, overrides = {}) {
  const requests = [];
  const delivered = [];
  const checkpoints = [];
  const controller = new AbortController();
  const options = {
    history: { version: 1, ids: [], queued: 0, startedAt: 1, updatedAt: 1 },
    limit: 20,
    signal: controller.signal,
    fetchPage: async (count, cursor) => {
      requests.push([count, cursor]);
      const page = pages.get(cursor);
      if (page instanceof Error) throw page;
      if (!page) throw Error("Unexpected cursor");
      return page;
    },
    enqueue: async (batch) => {
      delivered.push(...batch.map((row) => row.id));
      return batch.length;
    },
    checkpoint: (history) => checkpoints.push(history),
    ...overrides,
  };
  return { options, requests, delivered, checkpoints, controller };
}

test("partial page resumes at the same cursor and uses stable page size", async () => {
  const f = fixture(
    new Map([
      [undefined, { rows: rows("1", "2", "3"), cursor: "next" }],
      ["next", { rows: rows("4") }],
    ]),
    { limit: 2 },
  );
  assert.equal((await importLikes(f.options)).reason, "limit");
  assert.deepEqual(f.checkpoints.at(-1).ids, ["1", "2"]);
  assert.equal(f.checkpoints.at(-1).cursor, undefined);
  const next = await importLikes({
    ...f.options,
    limit: 9,
    history: f.checkpoints.at(-1),
  });
  assert.equal(next.reason, "end");
  assert.deepEqual(f.delivered, ["1", "2", "3", "4"]);
  assert.deepEqual(f.requests, [
    [LIKES_PAGE_SIZE, undefined],
    [LIKES_PAGE_SIZE, undefined],
    [LIKES_PAGE_SIZE, "next"],
  ]);
});

test("deduplicates repeated tweet IDs and counts only new queue rows", async () => {
  const f = fixture(new Map([[undefined, { rows: rows("1", "1", "2") }]]));
  f.options.enqueue = async (batch) => {
    assert.deepEqual(
      batch.map((row) => row.id),
      ["1", "2"],
    );
    return 1;
  };
  await importLikes(f.options);
  assert.deepEqual(f.checkpoints.at(-1).ids, ["1", "2"]);
  assert.equal(f.checkpoints.at(-1).queued, 1);
});

test("429 or network error preserves last successful checkpoint", async () => {
  const pages = new Map([
    [undefined, { rows: rows("1"), cursor: "next" }],
    ["next", Error("HTTP 429")],
  ]);
  const f = fixture(pages);
  await assert.rejects(importLikes(f.options), /429/);
  assert.equal(f.checkpoints.at(-1).cursor, "next");
  pages.set("next", { rows: rows("2") });
  await importLikes({ ...f.options, history: f.checkpoints.at(-1) });
  assert.deepEqual(f.delivered, ["1", "2"]);
});

test("pause during enqueue checkpoints accepted rows before stopping", async () => {
  const f = fixture(
    new Map([[undefined, { rows: rows("1"), cursor: "next" }]]),
  );
  f.options.enqueue = async () => {
    f.controller.abort();
    return 1;
  };
  await assert.rejects(importLikes(f.options), /abort/i);
  assert.deepEqual(f.checkpoints.at(-1).ids, ["1"]);
  assert.equal(f.checkpoints.at(-1).cursor, "next");
});

test("cursor cycle never advances beyond last safe checkpoint", async () => {
  const f = fixture(
    new Map([
      [undefined, { rows: rows("1"), cursor: "next" }],
      ["next", { rows: rows("2"), cursor: "next" }],
    ]),
  );
  await assert.rejects(importLikes(f.options), /Cursor repetido/);
  assert.equal(f.checkpoints.at(-1).cursor, "next");
  assert.deepEqual(f.delivered, ["1", "2"]);
});

test("enqueue rejection never advances cursor or marks rows seen", async () => {
  const f = fixture(
    new Map([[undefined, { rows: rows("1"), cursor: "next" }]]),
    {
      enqueue: async () => {
        throw Error("queue unavailable");
      },
    },
  );
  await assert.rejects(importLikes(f.options), /queue unavailable/);
  assert.equal(f.checkpoints.length, 0);
});

test("explicit numeric relay destinations only", () => {
  for (const id of ["123", "-100123", "-100123:42"])
    assert.equal(validRelayDestination(id), true);
  for (const id of ["", "default", "@channel", "123/4"])
    assert.equal(validRelayDestination(id), false);
});
