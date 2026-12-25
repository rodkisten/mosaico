import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeAppearanceFlag,
  normalizeAppearanceNumber,
} from "../src/appearance-preferences.ts";

test("missing font size preserves the default", () => {
  assert.equal(normalizeAppearanceNumber(null, 15, 11, 24), 15);
});

test("empty persisted value does not become zero", () => {
  assert.equal(normalizeAppearanceNumber(" ", 15, 11, 24), 15);
});

test("font size is clamped to its supported range", () => {
  assert.equal(normalizeAppearanceNumber("99", 15, 11, 24), 24);
  assert.equal(normalizeAppearanceNumber("-10", 15, 11, 24), 11);
});

test("malformed numbers preserve defaults", () => {
  for (const raw of ["NaN", "Infinity", "invalid"]) {
    assert.equal(normalizeAppearanceNumber(raw, 15, 11, 24), 15);
  }
});

test("fractional line height is preserved", () => {
  assert.equal(normalizeAppearanceNumber("1.35", 1.4, 1, 2), 1.35);
});

test("compact profile remains enabled by default", () => {
  assert.equal(normalizeAppearanceFlag(null), true);
});

test("explicitly disabled profile survives restoration", () => {
  assert.equal(normalizeAppearanceFlag("0"), false);
});

test("malformed flags use their fallback", () => {
  assert.equal(normalizeAppearanceFlag("invalid"), true);
  assert.equal(normalizeAppearanceFlag("invalid", false), false);
});

test("explicit flag values override defaults", () => {
  assert.equal(normalizeAppearanceFlag("1", false), true);
  assert.equal(normalizeAppearanceFlag("0", true), false);
});
