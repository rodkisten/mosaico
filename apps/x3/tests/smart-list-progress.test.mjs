import test from "node:test";
import assert from "node:assert/strict";
import {
  createSmartListProgress,
  flushSmartListEntries,
  smartListError,
} from "../src/smart-list-progress.ts";

test("partial batches retain confirmed additions", () => {
  const progress = createSmartListProgress();

  progress.confirmAddition();
  progress.confirmAddition();

  assert.deepEqual(progress.snapshot(), {
    added: 2,
    removed: 0,
  });
});

test("confirmed removals are counted independently", () => {
  const progress = createSmartListProgress();

  progress.confirmAddition();
  progress.confirmRemoval();

  assert.deepEqual(progress.snapshot(), {
    added: 1,
    removed: 1,
  });
});

test("snapshots remain immutable", () => {
  const progress = createSmartListProgress();
  const before = progress.snapshot();

  progress.confirmAddition();

  assert.equal(before.added, 0);
  assert.equal(progress.snapshot().added, 1);
});

test("history errors respect the API limit", () => {
  assert.equal(smartListError("x".repeat(3000)).length, 2000);
});

test("failed outbox entry does not block subsequent entries", async () => {
  const storage = new Map([
    ["a", "invalid"],
    ["b", "valid"],
  ]);

  const failures = await flushSmartListEntries(
    ["a", "b"],
    (key) => storage.get(key) ?? null,
    async (raw) => {
      if (raw === "invalid") throw Error("Invalid entry");
    },
    (key) => storage.delete(key),
  );

  assert.equal(failures.length, 1);
  assert.equal(storage.has("a"), true);
  assert.equal(storage.has("b"), false);
});

test("outbox preserves entries changed during upload", async () => {
  const storage = new Map([["a", "running"]]);

  await flushSmartListEntries(
    ["a"],
    (key) => storage.get(key) ?? null,
    async () => {
      storage.set("a", "complete");
    },
    (key) => storage.delete(key),
  );

  assert.equal(storage.get("a"), "complete");
});
