import test from "node:test";
import assert from "node:assert/strict";
import { smartListSyncDecision } from "../src/smart-list-conflict.ts";

const local = {
  id: "rule",
  targetId: "3",
  sourceIds: ["1", "2"],
  enabled: true,
  allowRemovals: true,
  intervalMs: 900_000,
  nextRunAt: 0,
};

const remote = { ...local, revision: 2 };

test("recovered paused rules never overwrite remote rules", () => {
  assert.equal(
    smartListSyncDecision(
      { ...local, enabled: false, allowRemovals: false },
      remote,
      2,
      true,
    ),
    "blocked",
  );
});

test("blocked conflicts stay blocked on subsequent cycles", () => {
  assert.equal(
    smartListSyncDecision({ ...local, enabled: false }, remote, 2, true),
    "blocked",
  );
});

test("revision mismatch never overwrites remote configuration", () => {
  assert.equal(
    smartListSyncDecision({ ...local, enabled: false }, remote, 1, false),
    "conflict",
  );
});

test("matching revision permits an explicit local change", () => {
  assert.equal(
    smartListSyncDecision({ ...local, enabled: false }, remote, 2, false),
    "update",
  );
});

test("missing previously synchronized rule is not recreated", () => {
  assert.equal(smartListSyncDecision(local, undefined, 2, false), "missing");
});

test("new rule can be created", () => {
  assert.equal(
    smartListSyncDecision(local, undefined, undefined, false),
    "create",
  );
});

test("schedule changes do not rewrite remote configuration", () => {
  assert.equal(
    smartListSyncDecision({ ...local, nextRunAt: 123 }, remote, 2, false),
    "unchanged",
  );
});

test("source ordering does not create false conflicts", () => {
  assert.equal(
    smartListSyncDecision(
      { ...local, sourceIds: ["2", "1"] },
      remote,
      2,
      false,
    ),
    "unchanged",
  );
});
