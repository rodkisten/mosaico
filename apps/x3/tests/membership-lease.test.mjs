import assert from "node:assert/strict";
import test from "node:test";

import {
  acquireMembershipLease,
  ownsMembershipLease,
  releaseMembershipLease,
  validMembershipLease,
  MEMBERSHIP_LEASE_MS,
} from "../src/membership-lease.ts";

const now = 100_000;

test("first owner acquires lease", () => {
  const lease = acquireMembershipLease(null, "a", now);

  assert.equal(lease.owner, "a");
  assert.equal(lease.expiresAt, now + MEMBERSHIP_LEASE_MS);
  assert.equal(ownsMembershipLease(lease, "a", now), true);
});

test("foreign owner cannot steal active lease", () => {
  const lease = acquireMembershipLease(null, "a", now);

  assert.deepEqual(acquireMembershipLease(lease, "b", now + 1), lease);
});

test("expired lease can be recovered", () => {
  const lease = acquireMembershipLease(null, "a", now);
  const next = acquireMembershipLease(lease, "b", lease.expiresAt);

  assert.equal(next.owner, "b");
});

test("same owner can renew lease", () => {
  const lease = acquireMembershipLease(null, "a", now);
  const next = acquireMembershipLease(lease, "a", now + 1000);

  assert.equal(next.expiresAt, lease.expiresAt + 1000);
});

test("foreign owner cannot release lease", () => {
  const lease = acquireMembershipLease(null, "a", now);

  assert.deepEqual(releaseMembershipLease(lease, "b"), lease);
});

test("owner releases lease", () => {
  const lease = acquireMembershipLease(null, "a", now);

  assert.equal(releaseMembershipLease(lease, "a"), null);
});

test("release is idempotent", () => {
  assert.equal(releaseMembershipLease(null, "a"), null);
});

test("expired owner is not authorized", () => {
  const lease = acquireMembershipLease(null, "a", now);

  assert.equal(ownsMembershipLease(lease, "a", lease.expiresAt), false);
});

test("invalid lease cannot block recovery", () => {
  assert.equal(validMembershipLease({}), false);

  assert.equal(acquireMembershipLease({}, "a", now).owner, "a");
});

test("invalid owner is rejected", () => {
  assert.throws(() => acquireMembershipLease(null, "", now));
});

test("lease acquisition does not mutate previous value", () => {
  const lease = acquireMembershipLease(null, "a", now);
  const before = { ...lease };

  acquireMembershipLease(lease, "a", now + 1000);

  assert.deepEqual(lease, before);
});

test("expired owner cannot release successor lease", () => {
  const lease = acquireMembershipLease(null, "a", now);
  const successor = acquireMembershipLease(lease, "b", lease.expiresAt);

  assert.deepEqual(releaseMembershipLease(successor, "a"), successor);
});
