import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { createGateway } from "./server.mjs";
import { createJobStore } from "./jobs.mjs";
import { createDeliveryStore } from "./delivery-store.mjs";
import { createDeliveryExecutor } from "./delivery-executor.mjs";
import { createDeliveryPump } from "./delivery-pump.mjs";
import { createDeliveryHandler } from "./delivery-http.mjs";

const JOB = "a".repeat(64);
const TOKEN = "x".repeat(64);

const input = {
  jobId: JOB,
  destination: "-1001234567890:73",
  presentation: {
    mediaType: "video",
    caption: "Original #tag",
    width: 1080,
    height: 1920,
  },
};

async function fixture(t, send) {
  const spool = await mkdtemp(join(tmpdir(), "relay-http-"));

  const uploads = createJobStore(spool);

  const db = new DatabaseSync(join(spool, "jobs.sqlite"));

  db.prepare(`
    INSERT INTO jobs
      (id, bytes, sha256, state, created_at, updated_at)
    VALUES (?, ?, ?, 'ready', ?, ?)
  `).run(JOB, 52_428_801, "b".repeat(64), Date.now(), Date.now());

  db.close();

  const store = createDeliveryStore(spool);
  const execute = createDeliveryExecutor({
    store,
    send,
  });

  const pump = createDeliveryPump({
    store,
    execute,
  });

  const server = createGateway(
    { token: TOKEN, spool },
    {
      handleJob: createDeliveryHandler({
        store,
        pump,
      }),
    },
  );

  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  t.after(async () => {
    await pump.stop();

    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });

    store.close();
    uploads.close();

    await rm(spool, {
      recursive: true,
      force: true,
    });
  });

  const base = "http://127.0.0.1:" + server.address().port;

  async function request(path, body, token = TOKEN) {
    const response = await fetch(base + path, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    return {
      status: response.status,
      body: await response.json(),
    };
  }

  return { request, pump, store };
}

test("HTTP enqueue is asynchronous and idempotent", async (t) => {
  let calls = 0;
  let release;

  const gate = new Promise((resolve) => {
    release = resolve;
  });

  const { request, pump } = await fixture(t, async () => {
    calls++;
    await gate;
    return { ok: true, messageId: 123 };
  });

  let id;

  try {
    const first = await request("/v1/deliveries", input);

    assert.equal(first.status, 202);

    id = first.body.delivery.id;

    const second = await request("/v1/deliveries", input);

    assert.equal(second.status, 202);
    assert.equal(second.body.delivery.id, id);

    const current = await request("/v1/deliveries/" + id);

    assert.equal(current.body.delivery.state, "sending");
  } finally {
    release();
  }

  await pump.tick();

  const final = await request("/v1/deliveries/" + id);

  assert.equal(final.body.delivery.state, "sent");
  assert.equal(final.body.delivery.messageId, "123");
  assert.equal(calls, 1);

  await request("/v1/deliveries", input);
  await pump.tick();

  assert.equal(calls, 1);
});

test("unauthorized requests never enqueue", async (t) => {
  let calls = 0;

  const { request, store } = await fixture(t, async () => {
    calls++;
  });

  const result = await request("/v1/deliveries", input, "invalid");

  assert.equal(result.status, 401);
  assert.equal(store.nextPending(), null);
  assert.equal(calls, 0);
});

test("changed presentation cannot reuse identity", async (t) => {
  const { request } = await fixture(t, async () => ({
    ok: true,
    messageId: 123,
  }));

  assert.equal((await request("/v1/deliveries", input)).status, 202);

  const conflict = await request("/v1/deliveries", {
    ...input,
    presentation: {
      ...input.presentation,
      caption: "Different",
    },
  });

  assert.equal(conflict.status, 409);
});

test("invalid input never reaches Telegram", async (t) => {
  let calls = 0;

  const { request } = await fixture(t, async () => {
    calls++;
  });

  const result = await request("/v1/deliveries", {
    ...input,
    destination: "invalid",
  });

  assert.equal(result.status, 400);
  assert.equal(calls, 0);
});

test("pump serializes concurrent ticks", async () => {
  let active = 0;
  let peak = 0;
  let calls = 0;

  const pump = createDeliveryPump({
    store: {
      nextPending: () => "job",
    },
    execute: async () => {
      calls++;
      active++;
      peak = Math.max(peak, active);

      await new Promise((resolve) => {
        setTimeout(resolve, 20);
      });

      active--;
    },
  });

  await Promise.all(Array.from({ length: 20 }, () => pump.tick()));

  assert.equal(peak, 1);
  assert.equal(calls, 1);

  await pump.stop();
});
