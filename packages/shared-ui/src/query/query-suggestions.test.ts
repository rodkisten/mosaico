import assert from "node:assert/strict";
import { test } from "node:test";
import { querySuggestions, hashtags } from "./query-suggestions.ts";

const lists = [
  { id: "123", name: "Design Systems" },
  { id: "456", name: "Frontend" },
];

test("suggests lists by id or name and supports exclusion", () => {
  const result = querySuggestions("-list:design", "", lists, [], []);
  assert.deepEqual(result.options, ["-list:123"]);
});

test("suggests history hashtags without duplicates", () => {
  const result = querySuggestions(
    "#rea",
    "#React",
    lists,
    [],
    ["#react", "#reactnative"],
  );
  assert.deepEqual(result.options, ["#reactnative"]);
});

test("supports Unicode hashtags", () => {
  assert.deepEqual(hashtags("#SãoPaulo #SãoPaulo #React"), [
    "#sãopaulo",
    "#react",
  ]);
});

test("suggests native operators", () => {
  const result = querySuggestions("filter:na", "", lists, [], []);
  assert.deepEqual(result.options, ["filter:native_video"]);
});
