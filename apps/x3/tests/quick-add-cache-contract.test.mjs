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

test("confirmed mutations update membership snapshots", () => {
  const source = readFileSync(
    new URL("../src/QuickAddPanel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(source, /reconcileMembership\(/);
  assert.match(source, /confirmed\.memberships = confirmedMemberships/);
  assert.match(source, /save\(membershipKey, confirmedMemberships,/);
});

test("cache is persisted before membership invalidation", () => {
  const mutation = quick.slice(quick.indexOf("done++;"));

  const persist = mutation.indexOf("await save(");

  const invalidate = mutation.indexOf('new Event("x3:membership-changed")');

  assert.ok(persist >= 0 && persist < invalidate);
});

test("profile invalidates both membership query caches", () => {
  assert.match(profile, /queryKey: \["profile-memberships-cache", account\]/);

  assert.match(profile, /queryKey: \["profile-memberships", account\]/);
});

test("unconfirmed cached data cannot bypass mutation guards", () => {
  const source = readFileSync(
    new URL("../src/QuickAddPanel.tsx", import.meta.url),
    "utf8",
  );
  const submit = source.slice(source.indexOf("async function submit("));
  assert.match(submit, /!selectionReady/);
  assert.match(submit, /await profileListSlots\(/);
  assert.match(submit, /Destino não confirmado/);
});
