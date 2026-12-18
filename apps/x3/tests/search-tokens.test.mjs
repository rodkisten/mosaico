import test from "node:test";
import assert from "node:assert/strict";
import { tokens, replaceList, listSelection } from "../src/search-tokens.ts";
test("preserves query bytes and quoted list text", () => {
  const q = 'filter:native_video  list:123 "list:456" -filter:replies';
  assert.equal(tokens(q).join(""), q);
  assert.equal(
    replaceList(q, "789"),
    'filter:native_video  list:789 "list:456" -filter:replies',
  );
});
test("does not rewrite ambiguous expressions", () => {
  for (const q of [
    "list:1 OR list:2",
    "list:1 -list:2",
    "(list:1)",
    "list:1 list:2",
  ])
    assert.equal(listSelection(q).editable, false);
});
