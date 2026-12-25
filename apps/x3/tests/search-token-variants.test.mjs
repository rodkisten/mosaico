import assert from "node:assert/strict";
import test from "node:test";

import {
  tokenKind,
  searchTokenVariants,
} from "../src/search-token-variants.ts";

const cases = [
  ["-filter:replies", "negation", "text-red-400"],
  ["NOT", "negation", "text-red-400"],
  ["OR", "operator", "text-purple-400"],
  ["AND", "operator", "text-purple-400"],
  ['"hello world"', "quoted", "text-green-400"],
  ["#Brasil", "hashtag", "text-sky-400"],
  ["@rod", "reference", "text-amber-400"],
  ["$ABC", "reference", "text-amber-400"],
  ["from:rod", "filter", "text-blue-400"],
  ["(", "group", "text-violet-400"],
  [")", "group", "text-violet-400"],
  ["hello", "plain", "text-inherit"],
  [" ", "plain", "text-inherit"],
];

for (const [token, kind, utility] of cases) {
  test(`token variant: ${JSON.stringify(token)}`, () => {
    assert.equal(tokenKind(token), kind);
    assert.ok(searchTokenVariants({ kind }).includes(utility));
  });
}

test("error severity retains token color", () => {
  const classes = searchTokenVariants({
    kind: "hashtag",
    severity: "error",
  });

  assert.ok(classes.includes("text-sky-400"));
  assert.ok(classes.includes("decoration-wavy"));
  assert.ok(classes.includes("decoration-red-400"));
});

test("warning severity retains token color", () => {
  const classes = searchTokenVariants({
    kind: "filter",
    severity: "warning",
  });

  assert.ok(classes.includes("text-blue-400"));
  assert.ok(classes.includes("decoration-amber-400"));
});

test("valid tokens have no diagnostic decoration", () => {
  const classes = searchTokenVariants({
    kind: "plain",
    severity: "none",
  });

  assert.ok(!classes.includes("underline"));
});
