import assert from "node:assert/strict";
import { test } from "node:test";
import { hashtagList } from "./query-suggestions.ts";

const lists = [
  { id: "1", name: "TypeScript" },
  { id: "2", name: "  #React  " },
  { id: "3", name: "Programação" },
];

test("matches case-insensitive hashtags", () => {
  assert.equal(hashtagList("#typescript", lists)?.id, "1");
});

test("matches negative hashtags", () => {
  assert.equal(hashtagList("-#TYPESCRIPT", lists)?.id, "1");
});

test("normalizes whitespace and list prefixes", () => {
  assert.equal(hashtagList("#react", lists)?.id, "2");
});

test("supports Unicode list names", () => {
  assert.equal(hashtagList("#PROGRAMAÇÃO", lists)?.id, "3");
});

test("rejects unknown hashtags", () => {
  assert.equal(hashtagList("#missing", lists), undefined);
});

test("rejects empty hashtags", () => {
  assert.equal(hashtagList("#", lists), undefined);
});

test("preserves the first matching list", () => {
  assert.equal(
    hashtagList("#react", [
      { id: "first", name: "React" },
      { id: "second", name: "react" },
    ])?.id,
    "first",
  );
});
