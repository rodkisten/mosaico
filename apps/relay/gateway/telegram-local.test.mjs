import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, open, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { normalizePresentation } from "./presentation.mjs";
import { createLocalTelegramSender } from "./telegram-local.mjs";

const id = "a".repeat(64);
const bytes = 50 * 1024 ** 2 + 1;

const presentation = {
  mediaType: "video",
  caption: "<b>Original</b> #tag",
  parseMode: "HTML",
  width: 1080,
  height: 1920,
  duration: 30,
};

async function fixture(t, transport) {
  const spool = await mkdtemp(join(tmpdir(), "relay-local-"));

  t.after(() =>
    rm(spool, {
      recursive: true,
      force: true,
    }),
  );

  const file = await open(join(spool, `${id}.media`), "wx", 0o600);

  try {
    await file.truncate(bytes);
  } finally {
    await file.close();
  }

  const send = createLocalTelegramSender({
    config: {
      spool,
      telegramOrigin: "http://127.0.0.1:18082",
      botToken: "123456:abcdefghijklmnopqrstuvwxyz",
    },
    jobStore: {
      status: () => ({ state: "ready", bytes }),
    },
    transport,
  });

  return {
    send,
    delivery: {
      job_id: id,
      destination: "-1001234567890:73",
      presentation_json: JSON.stringify(presentation),
    },
  };
}

function confirmed(overrides = {}) {
  return Response.json({
    ok: true,
    result: {
      message_id: 123,
      chat: { id: -1001234567890 },
      message_thread_id: 73,
      ...overrides,
    },
  });
}

test("preserves original caption and hashtags", () => {
  assert.equal(
    normalizePresentation(presentation).caption,
    presentation.caption,
  );
});

test("requires video geometry", () => {
  assert.throws(() =>
    normalizePresentation({
      ...presentation,
      width: null,
    }),
  );
});

test("rejects unsupported large photo delivery", () => {
  assert.throws(() =>
    normalizePresentation({
      mediaType: "photo",
    }),
  );
});

test("uses a disk-backed file with presentation and topic", async (t) => {
  const { send, delivery } = await fixture(t, async (url, init) => {
    assert.ok(url.endsWith("/sendVideo"));
    assert.equal(init.redirect, "manual");

    const form = init.body;

    assert.equal(form.get("video").size, bytes);
    assert.equal(form.get("caption"), presentation.caption);
    assert.equal(form.get("parse_mode"), "HTML");
    assert.equal(form.get("message_thread_id"), "73");
    assert.equal(form.get("width"), "1080");
    assert.equal(form.get("height"), "1920");

    return confirmed();
  });

  assert.deepEqual(await send(delivery), {
    ok: true,
    messageId: 123,
  });
});

test("rejects confirmation from another chat", async (t) => {
  const { send, delivery } = await fixture(t, async () =>
    confirmed({ chat: { id: 1 } }),
  );

  assert.deepEqual(await send(delivery), {
    ok: false,
    definitive: false,
  });
});

test("rejects confirmation from another topic", async (t) => {
  const { send, delivery } = await fixture(t, async () =>
    confirmed({ message_thread_id: 74 }),
  );

  assert.equal((await send(delivery)).ok, false);
});

test("network failure remains ambiguous", async (t) => {
  const { send, delivery } = await fixture(t, async () => {
    throw new Error("transport failure");
  });

  assert.deepEqual(await send(delivery), {
    ok: false,
    definitive: false,
  });
});

test("definitive API rejection is distinguished", async (t) => {
  const { send, delivery } = await fixture(t, async () =>
    Response.json({ ok: false, error_code: 400 }, { status: 400 }),
  );

  assert.deepEqual(await send(delivery), {
    ok: false,
    definitive: true,
  });
});

test("missing presentation prevents Telegram requests", async (t) => {
  let calls = 0;

  const { send, delivery } = await fixture(t, async () => {
    calls++;
    return confirmed();
  });

  const result = await send({
    ...delivery,
    presentation_json: null,
  });

  assert.equal(result.ok, false);
  assert.equal(calls, 0);
});
