import test from "node:test";
import assert from "node:assert/strict";
import { planSmartList } from "../src/smart-list-plan.ts";

const rule = { targetId: "3", sourceIds: ["1", "2"] };
const snapshot = (listId, userIds, complete = true) => ({
  listId,
  userIds,
  complete,
});

test("unions sources and reconciles both directions", () => {
  assert.deepEqual(
    planSmartList(rule, [
      snapshot("1", ["10", "20"]),
      snapshot("2", ["20", "30"]),
      snapshot("3", ["20", "40"]),
    ]),
    {
      additions: ["10", "30"],
      removals: ["40"],
      complete: true,
      desiredCount: 3,
    },
  );
});

test("keeps users present in another source", () => {
  const result = planSmartList(rule, [
    snapshot("1", []),
    snapshot("2", ["20"]),
    snapshot("3", ["20"]),
  ]);
  assert.deepEqual(result.removals, []);
  assert.deepEqual(result.additions, []);
});

test("never removes with missing or incomplete sources", () => {
  for (const sources of [[], [snapshot("2", [], false)]]) {
    const result = planSmartList(rule, [
      snapshot("1", ["10"]),
      snapshot("3", ["20"]),
      ...sources,
    ]);
    assert.deepEqual(result.removals, []);
    assert.equal(result.complete, false);
  }
});

test("does not mutate an incomplete target", () => {
  const result = planSmartList(rule, [
    snapshot("1", ["10"]),
    snapshot("2", []),
    snapshot("3", ["20"], false),
  ]);
  assert.deepEqual(result.additions, []);
  assert.deepEqual(result.removals, []);
});

test("rejects self references", () => {
  assert.throws(() =>
    planSmartList(
      {
        targetId: "3",
        sourceIds: ["3"],
      },
      [],
    ),
  );
});

test("unresolved source identity blocks removals", () => {
  const result = planSmartList(rule, [
    snapshot("1", ["unknown"]),
    snapshot("2", []),
    snapshot("3", ["20"]),
  ]);
  assert.deepEqual(result.removals, []);
  assert.equal(result.complete, false);
});
