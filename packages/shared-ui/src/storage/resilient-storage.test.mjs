import test from "node:test";
import assert from "node:assert/strict";
import { createResilientStorage } from "./resilient-storage.ts";

test("preserves drafts during storage failures", () => {
  const storage = createResilientStorage();
  const unavailable = {
    getItem() {
      throw new Error("unavailable");
    },
    setItem() {
      throw new Error("unavailable");
    },
    removeItem() {
      throw new Error("unavailable");
    },
  };

  assert.equal(storage.write("account:1", "query", unavailable), false);
  assert.equal(storage.read("account:1", unavailable), "query");
  assert.equal(storage.read("account:2", unavailable), null);
  storage.write("account:1", null, unavailable);
  assert.equal(storage.read("account:1", unavailable), null);
});

test("does not overwrite unsaved values with stale storage", () => {
  const storage = createResilientStorage();
  storage.write("key", "new", {
    setItem() {
      throw new Error("quota");
    },
  });
  assert.equal(storage.read("key", { getItem: () => "old" }), "new");
});
