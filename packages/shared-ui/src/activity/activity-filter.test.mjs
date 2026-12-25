import assert from "node:assert/strict";
import test from "node:test";
import { matchesActivity, normalizeActivityFilter } from "./activity-filter.ts";

const empty = {
  captured: 0,
  saved: null,
  sent: 0,
  pending: 0,
  failed: 0,
  uncertain: 0,
};

test("all includes unknown authors", () => {
  assert.equal(matchesActivity("all"), true);
});

test("unknown is distinct from observed zero", () => {
  assert.equal(matchesActivity("unknown"), true);
  assert.equal(matchesActivity("unknown", empty), false);
});

test("empty requires an observed zero", () => {
  assert.equal(matchesActivity("empty"), false);
  assert.equal(matchesActivity("empty", empty), true);
});

test("saved null is not positive evidence", () => {
  assert.equal(matchesActivity("saved", empty), false);
});

test("captured filters actual counts", () => {
  assert.equal(matchesActivity("captured", empty), false);
  assert.equal(matchesActivity("captured", { ...empty, captured: 2 }), true);
});

for (const field of ["sent", "pending", "failed", "uncertain"]) {
  test(`${field} filters actual counts`, () => {
    assert.equal(matchesActivity(field, empty), false);
    assert.equal(matchesActivity(field, { ...empty, [field]: 1 }), true);
  });
}

test("invalid stored preference falls back to all", () => {
  assert.equal(normalizeActivityFilter("invalid"), "all");
  assert.equal(normalizeActivityFilter(null), "all");
  assert.equal(normalizeActivityFilter("pending"), "pending");
});
