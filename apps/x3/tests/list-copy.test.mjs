import test from "node:test";
import assert from "node:assert/strict";
import { runListCopy } from "../src/list-copy.ts";

function fixture(overrides = {}) {
  const present = new Set(["1"]);
  const calls = [];
  const checkpoints = [];
  const reports = [];
  const options = {
    sourceId: "100",
    targetId: "200",
    chosen: ["1", "2", "3"],
    sourceMembers: ["1", "2", "3"],
    guard() {},
    cancelled: () => false,
    loadOwned: async () => ["200"],
    loadExisting: async () => [...present],
    add: async (id) => {
      calls.push(id);
      present.add(id);
    },
    checkpoint: async (remaining) => checkpoints.push([...remaining]),
    report: (progress) => reports.push(progress),
    phase() {},
    ...overrides,
  };
  return { options, present, calls, checkpoints, reports };
}

test("skips existing members, deduplicates selection and checkpoints each item", async () => {
  const f = fixture({ chosen: ["1", "2", "2", "3"] });
  const result = await runListCopy(f.options);
  assert.deepEqual(f.calls, ["2", "3"]);
  assert.deepEqual(f.checkpoints, [["2", "3"], ["3"], []]);
  assert.equal(result.done, 2);
  assert.equal(result.skipped, 1);
  assert.equal(result.cancelled, false);
});

test("cancel preserves remaining members and resumes from a fresh snapshot", async () => {
  const f = fixture();
  let cancel = false;
  f.options.cancelled = () => cancel;
  const checkpoint = f.options.checkpoint;
  f.options.checkpoint = async (remaining) => {
    await checkpoint(remaining);
    if (remaining.length === 1) cancel = true;
  };
  const first = await runListCopy(f.options);
  assert.equal(first.cancelled, true);
  assert.deepEqual(f.calls, ["2"]);
  assert.deepEqual(f.checkpoints.at(-1), ["3"]);
  cancel = false;
  f.options.checkpoint = checkpoint;
  const second = await runListCopy({
    ...f.options,
    chosen: f.checkpoints.at(-1),
  });
  assert.equal(second.cancelled, false);
  assert.deepEqual(f.calls, ["2", "3"]);
  assert.deepEqual(f.checkpoints.at(-1), []);
});

test("ambiguous acknowledgement is reconciled before another write", async () => {
  const f = fixture();
  const add = f.options.add;
  f.options.add = async (id) => {
    await add(id);
    throw Error("connection lost after server accepted");
  };
  await assert.rejects(runListCopy(f.options), /connection lost/);
  assert.deepEqual(f.checkpoints.at(-1), ["2", "3"]);
  assert.equal(f.reports.at(-1).attempted, "2");
  f.options.add = add;
  const result = await runListCopy({
    ...f.options,
    chosen: f.checkpoints.at(-1),
  });
  assert.deepEqual(f.calls, ["2", "3"]);
  assert.equal(result.skipped, 1);
  assert.equal(result.done, 1);
});

test("checkpoint failure after confirmed write does not require duplicate add", async () => {
  const f = fixture({ chosen: ["2", "3"] });
  const checkpoint = f.options.checkpoint;
  f.options.checkpoint = async () => {
    throw Error("storage unavailable");
  };
  await assert.rejects(runListCopy(f.options), /storage unavailable/);
  assert.deepEqual(f.calls, ["2"]);
  assert.equal(f.reports.at(-1).done, 1);
  f.options.checkpoint = checkpoint;
  const resumed = await runListCopy(f.options);
  assert.deepEqual(f.calls, ["2", "3"]);
  assert.equal(resumed.skipped, 1);
});

test("stale selection and unowned or same destination never write", async () => {
  for (const overrides of [
    { chosen: ["999"] },
    { chosen: ["1", "invalid"] },
    { loadOwned: async () => ["300"] },
    { targetId: "100" },
  ]) {
    const f = fixture(overrides);
    await assert.rejects(runListCopy(f.options));
    assert.deepEqual(f.calls, []);
    assert.deepEqual(f.checkpoints, []);
  }
});

test("account change during target lookup stops before mutation", async () => {
  const f = fixture();
  let changed = false;
  f.options.loadExisting = async () => {
    changed = true;
    return [];
  };
  f.options.guard = () => {
    if (changed) throw Error("Conta alterada");
  };
  await assert.rejects(runListCopy(f.options), /Conta alterada/);
  assert.deepEqual(f.calls, []);
});

test("cancel during ownership lookup does not fetch members or mutate", async () => {
  const f = fixture();
  let cancelled = false;
  f.options.loadOwned = async () => {
    cancelled = true;
    return ["200"];
  };
  f.options.cancelled = () => cancelled;
  f.options.loadExisting = async () => {
    throw Error("unexpected lookup");
  };
  const result = await runListCopy(f.options);
  assert.equal(result.cancelled, true);
  assert.deepEqual(f.calls, []);
});
