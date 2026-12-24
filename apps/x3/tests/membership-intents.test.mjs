import assert from "node:assert/strict";
import test from "node:test";

import {
  belongsToSession,
  enqueueMembershipIntent,
  optimisticMembership,
  settleMembershipIntent,
} from "../src/membership-intents.ts";

const intent = (id, selected = true) => ({
  id,
  selected,
  account: "123",
  handle: "rod",
});

test("optimistic addition", () => {
  assert.equal(optimisticMembership([], [intent("1")], "1"), true);
});

test("optimistic removal", () => {
  assert.equal(optimisticMembership(["1"], [intent("1", false)], "1"), false);
});

test("unrelated membership is preserved", () => {
  assert.equal(optimisticMembership(["2"], [intent("1")], "2"), true);
});

test("multiple lists can be queued independently", () => {
  const first = enqueueMembershipIntent([], intent("1"));
  const second = enqueueMembershipIntent(first, intent("2"));

  assert.equal(second.length, 2);
  assert.equal(first.length, 1);
});

test("duplicate pending list is rejected", () => {
  const first = enqueueMembershipIntent([], intent("1"));
  const second = enqueueMembershipIntent(first, intent("1", false));

  assert.equal(second.length, 1);
  assert.equal(second[0].selected, true);
});

test("settlement preserves other operations", () => {
  const first = intent("1");
  const second = intent("2");

  assert.deepEqual(settleMembershipIntent([first, second], first), [second]);
});

test("failed addition falls back to confirmed state", () => {
  const row = intent("1");
  const pending = settleMembershipIntent([row], row);

  assert.equal(optimisticMembership([], pending, "1"), false);
});

test("failed removal restores confirmed state", () => {
  const row = intent("1", false);
  const pending = settleMembershipIntent([row], row);

  assert.equal(optimisticMembership(["1"], pending, "1"), true);
});

test("confirmed removal survives settlement", () => {
  const row = intent("1", false);

  assert.equal(
    optimisticMembership([], settleMembershipIntent([row], row), "1"),
    false,
  );
});

test("account and profile isolation", () => {
  const row = intent("1");

  assert.equal(belongsToSession(row, "123", "ROD"), true);
  assert.equal(belongsToSession(row, "456", "rod"), false);
  assert.equal(belongsToSession(row, "123", "other"), false);
});

test("invalid identifiers cannot be queued", () => {
  assert.deepEqual(enqueueMembershipIntent([], intent("invalid")), []);

  assert.deepEqual(
    enqueueMembershipIntent([], {
      ...intent("1"),
      account: "",
    }),
    [],
  );
});
