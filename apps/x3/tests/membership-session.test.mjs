import assert from "node:assert/strict";
import test from "node:test";

import {
  MEMBERSHIP_SESSION_TTL,
  usableMembershipSession,
  reconcileMembership,
} from "../src/membership-session.ts";

const now = 100_000;

const session = {
  account: "123",
  handle: "rod",
  userId: "456",
  confirmedAt: now,
  lists: [{ id: "1" }, { id: "2" }],
  memberships: [{ id: "1" }],
};

test("reuses recently confirmed session", () => {
  assert.equal(usableMembershipSession(session, "123", "ROD", now), true);
});

test("expired session requires revalidation", () => {
  assert.equal(
    usableMembershipSession(
      session,
      "123",
      "rod",
      now + MEMBERSHIP_SESSION_TTL,
    ),
    false,
  );
});

test("rejects foreign account", () => {
  assert.equal(usableMembershipSession(session, "999", "rod", now), false);
});

test("rejects foreign profile", () => {
  assert.equal(usableMembershipSession(session, "123", "other", now), false);
});

test("rejects missing session", () => {
  assert.equal(usableMembershipSession(null, "123", "rod", now), false);
});

test("rejects invalid numeric identity", () => {
  assert.equal(
    usableMembershipSession(
      { ...session, userId: "unknown" },
      "123",
      "rod",
      now,
    ),
    false,
  );
});

test("rejects future timestamps", () => {
  assert.equal(usableMembershipSession(session, "123", "rod", now - 1), false);
});

test("confirmed addition preserves other memberships", () => {
  assert.deepEqual(
    reconcileMembership(session.memberships, { id: "2" }, true),
    [{ id: "1" }, { id: "2" }],
  );
});

test("confirmed addition is idempotent", () => {
  assert.deepEqual(
    reconcileMembership(session.memberships, { id: "1" }, true),
    [{ id: "1" }],
  );
});

test("confirmed removal preserves unrelated memberships", () => {
  assert.deepEqual(
    reconcileMembership([{ id: "1" }, { id: "2" }], { id: "1" }, false),
    [{ id: "2" }],
  );
});

test("reconciliation does not mutate previous snapshot", () => {
  reconcileMembership(session.memberships, { id: "1" }, false);

  assert.deepEqual(session.memberships, [{ id: "1" }]);
});
