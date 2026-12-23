import assert from "node:assert/strict";
import { test } from "node:test";
import { implicitOperator } from "./implicit-operator.ts";

test("ordinary terms imply AND", () => {
  assert.equal(implicitOperator("#react", "#typescript"), "AND");
});

test("adjacent authors imply OR", () => {
  assert.equal(implicitOperator("from:rod", "from:react"), "OR");
});

test("author matching is case insensitive", () => {
  assert.equal(implicitOperator("FROM:rod", "from:react"), "OR");
});

test("explicit operators suppress implicit operators", () => {
  for (const operator of ["AND", "OR", "NOT"]) {
    assert.equal(implicitOperator("react", operator), undefined);

    assert.equal(implicitOperator(operator, "react"), undefined);
  }
});

test("parentheses preserve existing semantics", () => {
  assert.equal(implicitOperator("(", "react"), undefined);

  assert.equal(implicitOperator("react", ")"), undefined);
});

test("negative authors preserve existing semantics", () => {
  assert.equal(implicitOperator("-from:rod", "from:react"), "AND");
});
