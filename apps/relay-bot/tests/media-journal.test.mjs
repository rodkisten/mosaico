import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  MediaJournal,
  mediaJobId,
  requiresReconciliation,
} from "../src/media/media-journal.ts";

const intent = {
  identity: "x:123456",
  destination: "-100123456:42",
  botId: "123456",
  operationId: "relay-delivery-1",
  bytes: 55 * 1024 * 1024,
  presentationHash: "a".repeat(64),
};

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), "relay-media-journal-"));

  t.after(() =>
    rm(directory, {
      recursive: true,
      force: true,
    }),
  );

  const journal = new MediaJournal(directory);

  await journal.initialize();

  return { directory, journal };
}

test("stable identity across repeated admission", () => {
  assert.equal(mediaJobId(intent), mediaJobId({ ...intent }));
});

test("destination topic participates in identity", () => {
  assert.notEqual(
    mediaJobId(intent),
    mediaJobId({
      ...intent,
      destination: "-100123456:43",
    }),
  );
});

test("bot identity participates in identity", () => {
  assert.notEqual(
    mediaJobId(intent),
    mediaJobId({ ...intent, botId: "654321" }),
  );
});

test("explicit operation participates in identity", () => {
  assert.notEqual(
    mediaJobId(intent),
    mediaJobId({
      ...intent,
      operationId: "relay-delivery-2",
    }),
  );
});

test("invalid sizes and destinations fail closed", () => {
  for (const bytes of [0, -1, NaN, 2_000_000_001]) {
    assert.throws(() => mediaJobId({ ...intent, bytes }));
  }

  assert.throws(() =>
    mediaJobId({
      ...intent,
      destination: "@unexpected",
    }),
  );
});

test("32 concurrent admissions create exactly one job", async (t) => {
  const { journal } = await fixture(t);

  const results = await Promise.all(
    Array.from({ length: 32 }, () => journal.admit(intent)),
  );

  assert.equal(results.filter((entry) => entry.created).length, 1);

  assert.equal(new Set(results.map((entry) => entry.record.id)).size, 1);
});

test("same identity with different bytes conflicts", async (t) => {
  const { journal } = await fixture(t);

  await journal.admit(intent);

  await assert.rejects(
    journal.admit({ ...intent, bytes: intent.bytes + 1 }),
    /idempotency_conflict/,
  );
});

test("presentation conflict cannot silently replace job", async (t) => {
  const { journal } = await fixture(t);

  await journal.admit(intent);

  await assert.rejects(
    journal.admit({
      ...intent,
      presentationHash: "b".repeat(64),
    }),
    /idempotency_conflict/,
  );
});

test("complete delivery survives journal reopening", async (t) => {
  const { directory, journal } = await fixture(t);
  const { record } = await journal.admit(intent);
  const { id } = record;

  await journal.transition(id, "pending", "downloading");
  await journal.transition(id, "downloading", "prepared");
  await journal.transition(id, "prepared", "sending");
  await journal.transition(id, "sending", "delivered", 123);

  const reopened = new MediaJournal(directory);
  const persisted = await reopened.read(id);

  assert.equal(persisted.state, "delivered");
  assert.equal(persisted.messageId, 123);

  const duplicate = await reopened.admit(intent);

  assert.equal(duplicate.created, false);
  assert.equal(duplicate.record.state, "delivered");
});

test("sending survives interruption without permission to resend", async (t) => {
  const { directory, journal } = await fixture(t);
  const { record } = await journal.admit(intent);
  const { id } = record;

  await journal.transition(id, "pending", "downloading");
  await journal.transition(id, "downloading", "prepared");
  await journal.transition(id, "prepared", "sending");

  const reopened = new MediaJournal(directory);
  const persisted = await reopened.read(id);

  assert.equal(requiresReconciliation(persisted.state), true);

  await assert.rejects(
    reopened.transition(id, "sending", "pending"),
    /invalid_media_transition/,
  );

  await reopened.transition(id, "sending", "uncertain");

  const duplicate = await reopened.admit(intent);

  assert.equal(duplicate.created, false);
  assert.equal(duplicate.record.state, "uncertain");
});

test("only one concurrent sender acquires transition", async (t) => {
  const { journal } = await fixture(t);
  const { record } = await journal.admit(intent);
  const { id } = record;

  await journal.transition(id, "pending", "downloading");
  await journal.transition(id, "downloading", "prepared");

  const results = await Promise.allSettled(
    Array.from({ length: 32 }, () =>
      journal.transition(id, "prepared", "sending"),
    ),
  );

  assert.equal(
    results.filter((entry) => entry.status === "fulfilled").length,
    1,
  );

  assert.equal((await journal.read(id)).state, "sending");
});

test("terminal rejected state cannot become sending", async (t) => {
  const { journal } = await fixture(t);
  const { record } = await journal.admit(intent);

  await journal.transition(record.id, "pending", "rejected");

  await assert.rejects(
    journal.transition(record.id, "rejected", "sending"),
    /invalid_media_transition/,
  );
});

test("journal stores hashes rather than raw identity", async (t) => {
  const { directory, journal } = await fixture(t);
  const { record } = await journal.admit(intent);

  const raw = await readFile(join(directory, `${record.id}.json`), "utf8");

  assert.equal(raw.includes(intent.identity), false);
  assert.equal(raw.includes(intent.destination), false);
  assert.equal(raw.includes(intent.operationId), false);
});
