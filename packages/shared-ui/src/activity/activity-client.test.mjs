import assert from "node:assert/strict";
import test from "node:test";

import {
  activityAuthorBatches,
  parseActivityBatch,
} from "./activity-response.ts";

import { createActivityCache } from "./activity-cache.ts";
import { createActivityClient } from "./activity-client.ts";

const counts = {
  captured: 12,
  saved: null,
  sent: 7,
  pending: 2,
  failed: 1,
  uncertain: 1,
};

function response(account, authors) {
  return {
    accountId: account,
    scope: "smart-capture",
    observedAt: 100,
    users: Object.fromEntries(authors.map((author) => [author, counts])),
  };
}

test("preserves unavailable saved counts", () => {
  const result = parseActivityBatch(response("1", ["2"]), "1", ["2"]);

  assert.equal(result.users["2"].saved, null);
  assert.equal(result.users["2"].captured, 12);
});

test("rejects mismatched account", () => {
  assert.throws(() => parseActivityBatch(response("1", ["2"]), "3", ["2"]));
});

test("rejects missing authors rather than inventing zero", () => {
  assert.throws(() => parseActivityBatch(response("1", []), "1", ["2"]));
});

test("rejects invalid counts", () => {
  const raw = response("1", ["2"]);
  raw.users["2"] = { ...counts, sent: -1 };

  assert.throws(() => parseActivityBatch(raw, "1", ["2"]));
});

test("rejects unexpected scope", () => {
  const raw = response("1", ["2"]);
  raw.scope = "all";

  assert.throws(() => parseActivityBatch(raw, "1", ["2"]));
});

test("splits and deduplicates authors", () => {
  const authors = Array.from({ length: 121 }, (_, i) => String(i + 1));

  const batches = activityAuthorBatches([...authors, "1"]);

  assert.deepEqual(
    batches.map((batch) => batch.length),
    [50, 50, 21],
  );
});

test("rejects username in place of author identity", () => {
  assert.throws(() => activityAuthorBatches(["@example"]));
});

test("cache isolates accounts", () => {
  const cache = createActivityCache();

  cache.write("1", "2", { counts, observedAt: 100 });

  assert.equal(cache.read("3", "2"), undefined);
  assert.equal(cache.read("1", "2").counts.sent, 7);
});

test("cache expires snapshots", () => {
  let now = 0;
  const cache = createActivityCache({ ttlMs: 30, clock: () => now });

  cache.write("1", "2", { counts, observedAt: 100 });
  now = 30;

  assert.equal(cache.read("1", "2"), undefined);
});

test("cache rejects older observations", () => {
  const cache = createActivityCache();

  cache.write("1", "2", { counts, observedAt: 100 });
  cache.write("1", "2", { counts, observedAt: 90 });

  assert.equal(cache.read("1", "2").observedAt, 100);
});

test("cache capacity is bounded", () => {
  const cache = createActivityCache({ capacity: 1 });

  cache.write("1", "2", { counts, observedAt: 100 });
  cache.write("1", "3", { counts, observedAt: 100 });

  assert.equal(cache.read("1", "2"), undefined);
  assert.ok(cache.read("1", "3"));
});

test("client batches 101 authors in three requests", async () => {
  const calls = [];
  const client = createActivityClient(async (account, authors) => {
    calls.push(authors.length);
    return response(account, authors);
  });

  const authors = Array.from({ length: 101 }, (_, i) => String(i + 1));
  const result = await client.read("1", authors);

  assert.deepEqual(calls, [50, 50, 1]);
  assert.equal(Object.keys(result).length, 101);
});

test("concurrent overlapping reads reuse requests", async () => {
  const calls = [];

  const client = createActivityClient(async (account, authors) => {
    calls.push([...authors]);
    return response(account, authors);
  });

  await Promise.all([
    client.read("1", ["2", "3"]),
    client.read("1", ["3", "4"]),
  ]);

  assert.deepEqual(calls, [["2", "3"], ["4"]]);
});

test("cache avoids repeated network requests", async () => {
  let calls = 0;

  const client = createActivityClient(async (account, authors) => {
    calls++;
    return response(account, authors);
  });

  await client.read("1", ["2"]);
  await client.read("1", ["2"]);

  assert.equal(calls, 1);
});

test("targeted invalidation preserves other cached authors", async () => {
  const calls = [];

  const client = createActivityClient(async (account, authors) => {
    calls.push([...authors]);
    return response(account, authors);
  });

  await client.read("1", ["2", "3"]);
  client.invalidate("1", "2");
  await client.read("1", ["2", "3"]);

  assert.deepEqual(calls, [["2", "3"], ["2"]]);
});

test("failed requests can be retried", async () => {
  let calls = 0;

  const client = createActivityClient(async (account, authors) => {
    calls++;

    if (calls === 1) throw Error("Network unavailable");

    return response(account, authors);
  });

  await assert.rejects(client.read("1", ["2"]));
  assert.ok((await client.read("1", ["2"]))["2"]);
});

test("invalidated responses cannot repopulate cache", async () => {
  let release;

  const client = createActivityClient(
    (account, authors) =>
      new Promise((resolve) => {
        release = () => resolve(response(account, authors));
      }),
  );

  const pending = client.read("1", ["2"]);
  await Promise.resolve();

  client.invalidate("1");
  release();

  await assert.rejects(pending, /invalidated/);
});
