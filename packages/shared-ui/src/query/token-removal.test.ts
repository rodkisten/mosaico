import assert from "node:assert/strict";
import { test } from "node:test";
import { removeTokenRange } from "./token-style.ts";

function remove(value: string, term: string) {
  const start = value.indexOf(term);

  assert.notEqual(start, -1);

  return removeTokenRange(value, {
    start,
    end: start + term.length,
  });
}

test("removes explicit AND", () => {
  assert.equal(remove("#react AND #typescript", "AND"), "#react #typescript");
});

test("removes explicit OR", () => {
  assert.equal(remove("#react OR #typescript", "OR"), "#react #typescript");
});

test("removes NOT independently", () => {
  assert.equal(remove("NOT #react", "NOT"), "#react");
});

test("removes opening parenthesis", () => {
  assert.equal(remove("(#react OR #vue)", "("), "#react OR #vue)");
});

test("removes closing parenthesis", () => {
  assert.equal(remove("(#react OR #vue)", ")"), "(#react OR #vue");
});

test("removes last token", () => {
  assert.equal(remove("#react #typescript", "#typescript"), "#react");
});

test("removes first token", () => {
  assert.equal(remove("#react #typescript", "#react"), "#typescript");
});

test("removes the only token", () => {
  assert.equal(remove("#react", "#react"), "");
});

test("preserves quoted whitespace", () => {
  assert.equal(
    remove('"hello   world" AND #react', "AND"),
    '"hello   world" #react',
  );
});

test("preserves unrelated whitespace", () => {
  assert.equal(remove("#a   #b AND #c   #d", "AND"), "#a   #b #c   #d");
});

test("removes only the selected repeated token", () => {
  assert.equal(
    removeTokenRange("#react OR #react", {
      start: 10,
      end: 16,
    }),
    "#react OR",
  );
});

test("rejects invalid ranges", () => {
  const value = "#react";

  for (const range of [
    { start: -1, end: 3 },
    { start: 3, end: 2 },
    { start: 0, end: 100 },
    { start: 0, end: 0 },
    { start: 0.5, end: 2 },
  ]) {
    assert.equal(removeTokenRange(value, range), value);
  }
});
