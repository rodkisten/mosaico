import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { createJobStore } from "./jobs.mjs";
import { createDeliveryStore } from "./delivery-store.mjs";
import { createDeliveryExecutor } from "./delivery-executor.mjs";

const JOB = "a".repeat(64);
const ID = "b".repeat(64);
const DESTINATION = "-1001234567890:73";

async function fixture(t) {
  const spool = await mkdtemp(join(tmpdir(), "relay-delivery-"));

  t.after(() =>
    rm(spool, {
      recursive: true,
      force: true,
    }),
  );

  const uploads = createJobStore(spool);
  uploads.close();

  const db = new DatabaseSync(join(spool, "jobs.sqlite"));

  db.prepare(`
    INSERT INTO jobs
      (id, bytes, sha256, state, created_at, updated_at)
    VALUES (?, ?, ?, 'ready', ?, ?)
  `).run(JOB, 52_428_801, "c".repeat(64), Date.now(), Date.now());

  db.close();

  const store = createDeliveryStore(spool);
  t.after(() => store.close());

  const input = {
    id: ID,
    jobId: JOB,
    destination: DESTINATION,
  };

  return { store, input };
}

test("delivery identity is idempotent", async (t) => {
  const { store, input } = await fixture(t);

  assert.equal(store.enqueue(input).state, "pending");
  assert.equal(store.enqueue(input).id, ID);
});

test("conflicting delivery identity is rejected", async (t) => {
  const { store, input } = await fixture(t);

  store.enqueue(input);

  assert.throws(
    () =>
      store.enqueue({
        ...input,
        id: "d".repeat(64),
      }),
    /DELIVERY_CONFLICT/,
  );
});

test("claim is exclusive", async (t) => {
  const { store, input } = await fixture(t);

  store.enqueue(input);

  assert.equal(store.claim(ID).state, "sending");
  assert.equal(store.claim(ID), null);
});

test("confirmed delivery cannot be repeated", async (t) => {
  const { store, input } = await fixture(t);

  store.enqueue(input);

  let calls = 0;

  const execute = createDeliveryExecutor({
    store,
    send: async () => {
      calls++;
      return { ok: true, messageId: 123 };
    },
  });

  const results = await Promise.all([execute(ID), execute(ID), execute(ID)]);

  assert.equal(calls, 1);
  assert.ok(results.some((job) => job.state === "sent"));
  assert.equal((await execute(ID)).state, "sent");
  assert.equal(store.status(ID).message_id, "123");
});

test("ambiguous delivery is never replayed", async (t) => {
  const { store, input } = await fixture(t);

  store.enqueue(input);

  let calls = 0;

  const execute = createDeliveryExecutor({
    store,
    send: async () => {
      calls++;
      throw new Error("connection interrupted");
    },
  });

  assert.equal((await execute(ID)).state, "uncertain");
  assert.equal((await execute(ID)).state, "uncertain");
  assert.equal(calls, 1);
});

test("definitive rejection is persisted", async (t) => {
  const { store, input } = await fixture(t);

  store.enqueue(input);

  const execute = createDeliveryExecutor({
    store,
    send: async () => ({
      ok: false,
      definitive: true,
    }),
  });

  assert.equal((await execute(ID)).state, "failed");
  assert.equal(store.claim(ID), null);
});

test("restart quarantines interrupted sends", async (t) => {
  const { store, input } = await fixture(t);

  store.enqueue(input);
  store.claim(ID);

  assert.equal(store.recover(), 1);
  assert.equal(store.status(ID).state, "uncertain");
  assert.equal(store.claim(ID), null);
});

test("invalid confirmation is not considered sent", async (t) => {
  const { store, input } = await fixture(t);

  store.enqueue(input);

  const execute = createDeliveryExecutor({
    store,
    send: async () => ({
      ok: true,
      messageId: null,
    }),
  });

  assert.equal((await execute(ID)).state, "uncertain");
});

test("topics remain independent", async (t) => {
  const { store, input } = await fixture(t);

  store.enqueue(input);

  const second = store.enqueue({
    ...input,
    id: "d".repeat(64),
    destination: "-1001234567890:74",
  });

  assert.equal(second.state, "pending");
  assert.equal(store.claim(ID).state, "sending");
  assert.equal(store.claim(second.id).state, "sending");
});

test("presentation is persisted and immutable", async (t) => {
  const { store, input } = await fixture(t);

  const presentation = {
    mediaType: "video",
    caption: "Original #tag",
    parseMode: "HTML",
    width: 1080,
    height: 1920,
  };

  const job = store.enqueue({
    ...input,
    presentation,
  });

  assert.equal(JSON.parse(job.presentation_json).caption, presentation.caption);

  assert.equal(store.enqueue({ ...input, presentation }).id, input.id);

  assert.throws(
    () =>
      store.enqueue({
        ...input,
        presentation: {
          ...presentation,
          caption: "Changed",
        },
      }),
    /DELIVERY_CONFLICT/,
  );
});
