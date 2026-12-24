import assert from "node:assert/strict";
import test from "node:test";

import { executeMembershipOperation } from "../src/membership-executor.ts";

const operation = {
  operationId: "operation-1",
  account: "100",
  handle: "example",
  userId: "200",
  listId: "300",
  selected: true,
  createdAt: 1000,
  attempts: 0,
  nextAt: 0,
};

function fixture(patch = {}) {
  const calls = [];

  const deps = {
    account: () => "100",
    online: () => true,
    now: () => 1000,
    cooldown: () => 0,

    current: async () => {
      calls.push("current");
      return false;
    },

    mutate: async () => {
      calls.push("mutate");
    },

    reconcile: async () => {
      calls.push("reconcile");
    },

    confirm: async () => {
      calls.push("confirm");
    },

    defer: async () => {
      calls.push("defer");
    },

    ...patch,
  };

  return {
    calls,
    deps,
    signal: new AbortController().signal,
  };
}

test("mutation precedes reconciliation and acknowledgment", async () => {
  const { deps, calls, signal } = fixture();

  assert.equal(
    await executeMembershipOperation(operation, deps, signal),
    "confirmed",
  );

  assert.deepEqual(calls, ["current", "mutate", "reconcile", "confirm"]);
});

test("already applied addition is not repeated", async () => {
  const { deps, calls, signal } = fixture({
    current: async () => true,
  });

  assert.equal(
    await executeMembershipOperation(operation, deps, signal),
    "confirmed",
  );

  assert.deepEqual(calls, ["reconcile", "confirm"]);
});

test("already applied removal is not repeated", async () => {
  const { deps, calls, signal } = fixture();

  assert.equal(
    await executeMembershipOperation(
      { ...operation, selected: false },
      deps,
      signal,
    ),
    "confirmed",
  );

  assert.deepEqual(calls, ["current", "reconcile", "confirm"]);
});

test("failed mutation is deferred", async () => {
  const { deps, calls, signal } = fixture({
    mutate: async () => {
      throw Error("Network failure");
    },
  });

  assert.equal(
    await executeMembershipOperation(operation, deps, signal),
    "deferred",
  );

  assert.deepEqual(calls, ["current", "defer"]);
});

test("failed reconciliation never acknowledges", async () => {
  const { deps, calls, signal } = fixture({
    reconcile: async () => {
      throw Error("Storage failure");
    },
  });

  assert.equal(
    await executeMembershipOperation(operation, deps, signal),
    "deferred",
  );

  assert.deepEqual(calls, ["current", "mutate", "defer"]);
});

test("retry after ambiguous response does not repeat mutation", async () => {
  let selected = false;
  let mutations = 0;

  const { deps, signal } = fixture({
    current: async () => selected,

    mutate: async () => {
      mutations++;
      selected = true;
      throw Error("Response lost");
    },
  });

  assert.equal(
    await executeMembershipOperation(operation, deps, signal),
    "deferred",
  );

  assert.equal(
    await executeMembershipOperation(operation, deps, signal),
    "confirmed",
  );

  assert.equal(mutations, 1);
});

test("foreign account is skipped", async () => {
  const { deps, calls, signal } = fixture({
    account: () => "999",
  });

  assert.equal(
    await executeMembershipOperation(operation, deps, signal),
    "skipped",
  );

  assert.deepEqual(calls, []);
});

test("offline operation remains pending", async () => {
  const { deps, calls, signal } = fixture({
    online: () => false,
  });

  assert.equal(
    await executeMembershipOperation(operation, deps, signal),
    "skipped",
  );

  assert.deepEqual(calls, []);
});

test("server cooldown prevents queries", async () => {
  const { deps, calls, signal } = fixture({
    cooldown: () => 2000,
  });

  assert.equal(
    await executeMembershipOperation(operation, deps, signal),
    "skipped",
  );

  assert.deepEqual(calls, []);
});

test("future retry deadline prevents execution", async () => {
  const { deps, calls, signal } = fixture();

  assert.equal(
    await executeMembershipOperation(
      { ...operation, nextAt: 2000 },
      deps,
      signal,
    ),
    "skipped",
  );

  assert.deepEqual(calls, []);
});

test("account switch during query prevents mutation", async () => {
  let account = "100";

  const { deps, calls, signal } = fixture({
    account: () => account,

    current: async () => {
      account = "999";
      return false;
    },
  });

  assert.equal(
    await executeMembershipOperation(operation, deps, signal),
    "skipped",
  );

  assert.deepEqual(calls, []);
});

test("aborted execution preserves pending operation", async () => {
  const controller = new AbortController();

  const { deps, calls } = fixture();

  controller.abort();

  assert.equal(
    await executeMembershipOperation(operation, deps, controller.signal),
    "skipped",
  );

  assert.deepEqual(calls, []);
});
