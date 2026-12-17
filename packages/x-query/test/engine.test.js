import assert from "node:assert/strict";
import test from "node:test";
import {
  parseQueryBlocks,
  compileBlockTree,
  QueryEngine,
  parseLocalDirectives,
} from "../src/index.js";

test("AND binds more tightly than OR", () => {
  const tree = parseQueryBlocks("alpha OR beta gamma");
  assert.equal(tree.op, "OR");
  assert.equal(tree.children[1].op, "AND");
});

test("negated groups survive parsing", () => {
  const tree = parseQueryBlocks("alpha -(beta OR gamma)");
  assert.equal(tree.children[1].not, true);
  assert.equal(tree.children[1].op, "OR");
});

test("Unicode hashtags and phrases round trip", () => {
  const tree = parseQueryBlocks('#café "duas palavras"');
  assert.equal(compileBlockTree(tree), '(#café "duas palavras")');
});

test("invalid expressions are rejected", () => {
  for (const query of ["alpha OR", "(alpha", "alpha AND"]) {
    assert.throws(() => parseQueryBlocks(query));
  }
});

test("normalization deduplicates global media filters", () => {
  assert.equal(
    QueryEngine.normalized("filter:native_video alpha filter:native_video"),
    "filter:native_video alpha",
  );
});

test("local directives are separated from native search", () => {
  const result = parseLocalDirectives("alpha links:example.com/**");
  assert.equal(result.native, "alpha");
  assert.deepEqual(result.local, [
    { kind: "links", pattern: "example.com/**" },
  ]);
});
