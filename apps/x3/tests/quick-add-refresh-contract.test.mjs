import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(
  new URL("../src/QuickAddPanel.tsx", import.meta.url),
  "utf8",
);

test("refresh and mutation states are independent", () => {
  assert.match(source, /const busy = false/);
  assert.match(
    source,
    /\[refreshing,\s*setRefreshing\]\s*=\s*useState\(true\)/,
  );
});

test("cached memberships enable selection", () => {
  assert.match(
    source,
    /if \(Array\.isArray\(cachedMemberships\)\)[\s\S]*?setSelectionReady\(\s*cached\.length > 0 && Boolean\(identity\.current\),?\s*\)/,
  );
});

test("refresh does not disable available selections", () => {
  assert.match(source, /disabled=\{!selectionReady \|\| queued\}/);
  assert.doesNotMatch(source, /disabled=\{[^}]*refreshing/);
});

test("missing membership snapshots cannot enable selection", () => {
  assert.match(source, /setSelectionReady\(false\)/);
});

test("mutation is delegated to the persistent executor", () => {
  assert.match(source, /await persistMembershipOperation\(operation\)/);
  assert.doesNotMatch(source, /await addMember\(/);
  assert.doesNotMatch(source, /await removeMember\(/);
});

test("mutation invalidates earlier refresh revisions", () => {
  assert.match(source, /revision\.current\+\+/);
  assert.match(source, /revision\.current === initialRevision/);
  assert.match(source, /if \(!canApplyRefresh\(\)\) return;/);
});

test("failed refresh retains cached selection", () => {
  const start = source.indexOf("if (canApplyRefresh()) {");

  assert.ok(start >= 0);

  const failure = source.slice(start, source.indexOf("} finally", start));

  assert.doesNotMatch(failure, /setSelectionReady\(false\)/);
});

test("retry cannot interrupt active mutation", () => {
  assert.match(source, /loadFailed && !busy && !refreshing/);
});

test("pending lists use independent optimistic state", () => {
  assert.match(source, /optimisticMembership\(/);
  assert.match(source, /aria-busy=\{queued\}/);
  assert.match(source, /queueSelection\(l\.id,/);
});

test("interface delegates mutations to persistent outbox", () => {
  assert.match(source, /readMembershipOutbox\(account\)/);
  assert.match(source, /persistMembershipOperation\(operation\)/);
  assert.match(source, /persisting\.current/);
});
