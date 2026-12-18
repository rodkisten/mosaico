import assert from "node:assert/strict";
import test from "node:test";
import { parseQueryBlocks, serializeNative } from "../src/index.js";

const compile = (query) => serializeNative(parseQueryBlocks(query));

test("mixed groups retain explicit precedence", () => {
  assert.equal(compile("alpha OR beta gamma"), "alpha OR (beta gamma)");
  assert.equal(compile("(alpha OR beta) gamma"), "(alpha OR beta) gamma");
});

test("negation is distributed to native terms", () => {
  assert.equal(
    compile("alpha -(list:123 OR from:nasa OR #space)"),
    "alpha -list:123 -from:nasa -#space",
  );
  assert.equal(compile("alpha -(beta gamma)"), "alpha (-beta OR -gamma)");
});

test("duplicate terms are removed only within their group", () => {
  assert.equal(compile("alpha alpha (beta OR gamma)"), "alpha (beta OR gamma)");
  assert.equal(
    compile("(alpha beta) OR (alpha gamma)"),
    "(alpha beta) OR (alpha gamma)",
  );
});

test("quoted phrases and numeric list IDs are preserved", () => {
  assert.equal(
    compile(
      'list:2117374502367850555 "duas palavras" -list:1174844444815822849',
    ),
    'list:2117374502367850555 "duas palavras" -list:1174844444815822849',
  );
});
