import assert from "node:assert/strict";
import { test } from "node:test";
import { createRelayChannelStore } from "../src/relay-channel-store.ts";

test("concurrent channel discovery shares one request", async () => {
  const store = createRelayChannelStore();
  let calls = 0;
  const request = async () => {
    calls++;
    return [{ id: "1", name: "Default" }];
  };

  const results = await Promise.all([
    store.discover("scope", request),
    store.discover("scope", request),
  ]);

  assert.equal(calls, 1);
  assert.deepEqual(results[0], results[1]);
});

test("channel scopes remain isolated", async () => {
  const store = createRelayChannelStore();

  const first = await store.discover("a", async () => ["1"]);
  const second = await store.discover("b", async () => ["2"]);

  assert.equal(first[0].id, "1");
  assert.equal(second[0].id, "2");
});

test("fresh channels avoid another remote request", async () => {
  const store = createRelayChannelStore();

  await store.discover("scope", async () => ["1"]);

  const result = await store.discover("scope", async () => {
    throw Error("Unexpected request");
  });

  assert.equal(result[0].id, "1");
});

test("expired channels are revalidated", async () => {
  let now = 0;
  const store = createRelayChannelStore(() => now);

  await store.discover("scope", async () => ["1"]);
  now = 60_001;

  const result = await store.discover("scope", async () => ["2"]);

  assert.equal(result[0].id, "2");
});

test("manual verification bypasses fresh cache", async () => {
  const store = createRelayChannelStore();

  await store.discover("scope", async () => ["1"]);

  const result = await store.discover("scope", async () => ["2"], true);

  assert.equal(result[0].id, "2");
});

test("failed discovery permits another attempt", async () => {
  const store = createRelayChannelStore();

  await assert.rejects(
    store.discover("scope", async () => {
      throw Error("Offline");
    }),
  );

  const result = await store.discover("scope", async () => ["1"]);

  assert.equal(result[0].id, "1");
});

test("confirmed empty channels are cached", async () => {
  const store = createRelayChannelStore();

  await store.discover("scope", async () => []);

  const result = await store.discover("scope", async () => {
    throw Error("Unexpected request");
  });

  assert.deepEqual(result, []);
});
