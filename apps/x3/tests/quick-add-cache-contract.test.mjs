import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const quick = readFileSync(
  new URL("../src/QuickAddPanel.tsx", import.meta.url),
  "utf8",
);

const profile = readFileSync(
  new URL("../src/ProfileLists.tsx", import.meta.url),
  "utf8",
);

test("quick add reuses profile membership storage", () => {
  assert.match(quick, /"profile-memberships:" \+ handle\.toLowerCase\(\)/);

  assert.match(profile, /"profile-memberships:" \+ normalizedHandle/);
});

test("quick add hydrates memberships before remote query", () => {
  const hydration = quick.indexOf("setExisting(cachedMemberships.map");

  const remote = quick.indexOf("await profileListSlots(");

  assert.ok(hydration >= 0 && hydration < remote);
});

test("successful snapshots persist owned lists and memberships", () => {
  assert.match(quick, /save\("confirmed-owned-lists", own, account\)/);

  assert.match(quick, /save\(membershipKey, memberships, account\)/);
});

test("quick add persists intent before remote execution", () => {
  assert.match(quick, /await persistMembershipOperation\(operation\)/);
  assert.doesNotMatch(quick, /await addMember\(/);
  assert.doesNotMatch(quick, /await removeMember\(/);
});

test("profile invalidates both membership query caches", () => {
  assert.match(profile, /queryKey: \["profile-memberships-cache", account\]/);

  assert.match(profile, /queryKey: \["profile-memberships", account\]/);
});

test("unconfirmed cached data cannot bypass mutation guards", () => {
  assert.match(quick, /!selectionReady/);
  assert.match(quick, /!lists\.some/);
  assert.match(quick, /userId = identity\.current/);
});
