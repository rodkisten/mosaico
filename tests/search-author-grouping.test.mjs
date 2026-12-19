import test from "node:test";
import assert from "node:assert/strict";
import { groupAdjacentAuthors } from "../packages/x-query/src/group-authors.js";

for (const [input, expected] of [
  [
    "from:alice from:bob filter:native_video",
    "(from:alice OR from:bob) filter:native_video",
  ],
  ["from:alice AND from:bob", "from:alice AND from:bob"],
  ['"text from:alice from:bob"', '"text from:alice from:bob"'],
  ["-from:alice -from:bob", "-from:alice -from:bob"],
  ["NOT from:alice from:bob", "NOT from:alice from:bob"],
  ["(from:alice from:bob) OR #topic", "((from:alice OR from:bob)) OR #topic"],
]) {
  test("author grouping: " + input, () => {
    assert.equal(groupAdjacentAuthors(input), expected);
  });
}
