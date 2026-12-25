import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const original = await readFile(
  new URL("../src/query-draft-storage.ts", import.meta.url),
  "utf8",
);

const sharedStorageUrl = new URL(
  "../../../packages/shared-ui/src/storage/resilient-storage.ts",
  import.meta.url,
).href;

let moduleSequence = 0;

async function load(namespace = "") {
  const source = original
    .replace(
      'import { storageKey } from "./channel";',
      `const storageKey = (key) =>
      ${JSON.stringify(namespace)} + key;`,
    )
    .replace(
      "../../../packages/shared-ui/src/storage/resilient-storage",
      sharedStorageUrl,
    );

  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
    },
  }).outputText;

  return import(
    "data:text/javascript;base64," +
      Buffer.from(compiled).toString("base64") +
      "#instance-" +
      ++moduleSequence
  );
}

function memoryStorage() {
  const values = new Map();

  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

test("stable release preserves existing query keys", async () => {
  const { queryDraftKey, readQueryDraft } = await load();
  const storage = memoryStorage();

  storage.setItem("x3.hashtag-query.v1:123", "#existing");

  assert.equal(queryDraftKey("123"), "x3.hashtag-query.v1:123");

  assert.equal(readQueryDraft("123", storage), "#existing");
});

test("query survives repeated reads", async () => {
  const { readQueryDraft, writeQueryDraft } = await load();
  const storage = memoryStorage();
  const query = '#video -filter:replies "hello world"';

  assert.equal(writeQueryDraft("123", query, storage), true);

  assert.equal(readQueryDraft("123", storage), query);
  assert.equal(readQueryDraft("123", storage), query);
});

test("accounts cannot share drafts", async () => {
  const { readQueryDraft, writeQueryDraft } = await load();
  const storage = memoryStorage();

  writeQueryDraft("123", "#first", storage);
  writeQueryDraft("456", "#second", storage);

  assert.equal(readQueryDraft("123", storage), "#first");
  assert.equal(readQueryDraft("456", storage), "#second");
  assert.equal(readQueryDraft("789", storage), "");
});

test("experimental releases use independent namespaces", async () => {
  const stable = await load();
  const preview = await load("x3-channel:preview:");
  const storage = memoryStorage();

  stable.writeQueryDraft("123", "#stable", storage);
  preview.writeQueryDraft("123", "#preview", storage);

  assert.equal(stable.readQueryDraft("123", storage), "#stable");

  assert.equal(preview.readQueryDraft("123", storage), "#preview");
});

test("clearing a draft removes its persisted value", async () => {
  const { queryDraftKey, readQueryDraft, writeQueryDraft } = await load();

  const storage = memoryStorage();

  writeQueryDraft("123", "#test", storage);
  writeQueryDraft("123", "", storage);

  assert.equal(storage.getItem(queryDraftKey("123")), null);
  assert.equal(readQueryDraft("123", storage), "");
});

test("missing account cannot access persistence", async () => {
  const { readQueryDraft, writeQueryDraft } = await load();

  const storage = {
    getItem() {
      assert.fail("Unexpected storage read");
    },
    setItem() {
      assert.fail("Unexpected storage write");
    },
    removeItem() {
      assert.fail("Unexpected storage removal");
    },
  };

  assert.equal(readQueryDraft("", storage), "");
  assert.equal(writeQueryDraft("", "#test", storage), false);
});

test("storage failures do not propagate into UI", async () => {
  const { readQueryDraft, writeQueryDraft } = await load();

  const unavailable = () => {
    throw Error("Storage unavailable");
  };

  const storage = {
    getItem: unavailable,
    setItem: unavailable,
    removeItem: unavailable,
  };

  assert.equal(readQueryDraft("123", storage), "");
  assert.equal(writeQueryDraft("123", "#test", storage), false);
  assert.equal(writeQueryDraft("123", "", storage), false);
});

test("fallback retains unsaved account drafts", async () => {
  const { readQueryDraft, writeQueryDraft } = await load();

  const unavailable = () => {
    throw new Error("Storage unavailable");
  };

  const storage = {
    getItem: unavailable,
    setItem: unavailable,
    removeItem: unavailable,
  };

  assert.equal(writeQueryDraft("123", "#offline", storage), false);

  assert.equal(readQueryDraft("123", storage), "#offline");

  assert.equal(readQueryDraft("456", storage), "");

  assert.equal(writeQueryDraft("123", "", storage), false);

  assert.equal(readQueryDraft("123", storage), "");
});

test("fallback wins over stale storage until successful write", async () => {
  const { readQueryDraft, writeQueryDraft } = await load();
  const storage = memoryStorage();

  writeQueryDraft("123", "#old", storage);

  const unavailable = {
    ...storage,
    setItem() {
      throw new Error("Quota exceeded");
    },
  };

  assert.equal(writeQueryDraft("123", "#new", unavailable), false);

  assert.equal(readQueryDraft("123", storage), "#new");

  assert.equal(writeQueryDraft("123", "#recovered", storage), true);

  assert.equal(readQueryDraft("123", storage), "#recovered");
});

test("fallback preserves independent channel namespaces", async () => {
  const stable = await load();
  const preview = await load("x3-channel:preview:");

  const unavailable = () => {
    throw new Error("Storage unavailable");
  };

  const storage = {
    getItem: unavailable,
    setItem: unavailable,
    removeItem: unavailable,
  };

  stable.writeQueryDraft("123", "#stable", storage);
  preview.writeQueryDraft("123", "#preview", storage);

  assert.equal(stable.readQueryDraft("123", storage), "#stable");

  assert.equal(preview.readQueryDraft("123", storage), "#preview");
});
