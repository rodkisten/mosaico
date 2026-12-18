import test from "node:test";
import assert from "node:assert/strict";
import {
  lex,
  diagnostics,
  listSelection,
  replaceList,
} from "../src/search-tokens.ts";
test("lossless quoted operators", () => {
  const q = 'LIST:123 url:"foo bar" -"list:456"  #café';
  assert.equal(
    lex(q)
      .map((t) => t.text)
      .join(""),
    q,
  );
  assert.equal(
    replaceList(q, "789"),
    'LIST:789 url:"foo bar" -"list:456"  #café',
  );
});
test("invalid expressions are never rewritten", () => {
  for (const q of [
    "list:1 AND",
    'list:1 "open',
    "list:1 )",
    "list:1 list:other",
    "list:1 OR x",
    "list:1 textre:/x y/",
  ])
    assert.equal(listSelection(q).editable, false, q);
});
test("diagnostic spans", () => {
  assert.equal(diagnostics("#café #CAFÉ")[0].severity, "warning");
  assert.ok(diagnostics("(foo OR bar").some((i) => i.severity === "error"));
  assert.deepEqual(diagnostics('list:1 -filter:replies "a b"'), []);
});
