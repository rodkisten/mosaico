import assert from "node:assert/strict";
import test from "node:test";

import {
  acknowledgeMembershipOperation,
  deferMembershipOperation,
  dueMembershipOperations,
  enqueueMembershipOperation,
  normalizeMembershipOutbox,
  validMembershipOperation,
} from "../src/membership-outbox.ts";

const now = 1_800_000_000_000;

function operation(patch = {}) {
  return {
    operationId: "operation-1",
    account: "100",
    handle: "example",
    userId: "200",
    listId: "300",
    selected: true,
    createdAt: now,
    attempts: 0,
    nextAt: 0,
    ...patch,
  };
}

test("accepts numeric identity and destination", () => {
  assert.equal(validMembershipOperation(operation()), true);
});

test("rejects missing numeric user identity", () => {
  assert.equal(validMembershipOperation(operation({ userId: "" })), false);
});

test("rejects malformed retry metadata", () => {
  assert.equal(validMembershipOperation(operation({ attempts: -1 })), false);
});

test("persists addition intent", () => {
  const row = operation();

  assert.deepEqual(enqueueMembershipOperation([], row), [row]);
});

test("persists removal intent", () => {
  const row = operation({ selected: false });

  assert.deepEqual(enqueueMembershipOperation([], row), [row]);
});

test("duplicate operation ID is idempotent", () => {
  const row = operation();

  assert.deepEqual(enqueueMembershipOperation([row], row), [row]);
});

test("duplicate destination intent is deduplicated", () => {
  const row = operation();

  assert.deepEqual(
    enqueueMembershipOperation(
      [row],
      operation({ operationId: "operation-2" }),
    ),
    [row],
  );
});

test("opposite pending operation is not overwritten", () => {
  const row = operation();

  assert.throws(
    () =>
      enqueueMembershipOperation(
        [row],
        operation({
          operationId: "operation-2",
          selected: false,
        }),
      ),
    /pendente/,
  );
});

test("independent destinations can coexist", () => {
  const row = operation();

  const other = operation({
    operationId: "operation-2",
    listId: "301",
  });

  assert.deepEqual(enqueueMembershipOperation([row], other), [row, other]);
});

test("acknowledgment preserves unrelated operations", () => {
  const first = operation();

  const second = operation({
    operationId: "operation-2",
    listId: "301",
  });

  assert.deepEqual(
    acknowledgeMembershipOperation([first, second], first.operationId),
    [second],
  );
});

test("normalization isolates account", () => {
  const own = operation();

  const foreign = operation({
    account: "999",
    operationId: "foreign",
  });

  assert.deepEqual(normalizeMembershipOutbox([own, foreign, null, {}], "100"), [
    own,
  ]);
});

test("queue survives serialization", () => {
  const rows = [operation()];

  assert.deepEqual(
    normalizeMembershipOutbox(JSON.parse(JSON.stringify(rows)), "100"),
    rows,
  );
});

test("failure retains intent and schedules retry", () => {
  const row = operation();

  const [next] = deferMembershipOperation([row], row.operationId, now);

  assert.equal(next.attempts, 1);
  assert.equal(next.nextAt, now + 5_000);
  assert.equal(next.selected, row.selected);
  assert.equal(next.userId, row.userId);
  assert.equal(row.attempts, 0);
});

test("server cooldown takes precedence", () => {
  const row = operation();
  const cooldown = now + 300_000;

  const [next] = deferMembershipOperation(
    [row],
    row.operationId,
    now,
    cooldown,
  );

  assert.equal(next.nextAt, cooldown);
});

test("retry cannot shorten an existing deadline", () => {
  const row = operation({
    nextAt: now + 600_000,
  });

  const [next] = deferMembershipOperation([row], row.operationId, now);

  assert.equal(next.nextAt, row.nextAt);
});

test("retry backoff is bounded", () => {
  const row = operation({ attempts: 99 });

  const [next] = deferMembershipOperation([row], row.operationId, now);

  assert.equal(next.nextAt, now + 900_000);
});

test("only due operations from current account run", () => {
  const own = operation();

  const future = operation({
    operationId: "future",
    nextAt: now + 1000,
  });

  const foreign = operation({
    operationId: "foreign",
    account: "999",
  });

  assert.deepEqual(
    dueMembershipOperations([foreign, future, own], "100", now),
    [own],
  );
});

test("queue preserves chronological order", () => {
  const first = operation({
    createdAt: now - 1000,
  });

  const second = operation({
    operationId: "operation-2",
  });

  assert.deepEqual(dueMembershipOperations([second, first], "100", now), [
    first,
    second,
  ]);
});
