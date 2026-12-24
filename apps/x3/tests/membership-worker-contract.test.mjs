import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(
  new URL("../src/membership-worker.ts", import.meta.url),
  "utf8",
);

test("worker uses persistent lease coordination", () => {
  assert.match(source, /await claimMembershipLease\(account, owner\)/);
  assert.doesNotMatch(source, /navigator\.locks/);
  assert.doesNotMatch(source, /locks\.request\(/);
});

test("every acquisition uses unique ownership", () => {
  assert.match(source, /const owner = crypto\.randomUUID\(\)/);
});

test("lease is acquired before reading pending operations", () => {
  const start = source.indexOf("async function drainWithMembershipLease(");

  const worker = source.slice(start);

  assert.ok(
    worker.indexOf("await claimMembershipLease(") <
      worker.indexOf("await readMembershipOutbox("),
  );
});

test("lease is released in finally", () => {
  assert.match(source, /finally\s*\{[\s\S]*?await relinquishMembershipLease\(/);
});

test("worker processes one operation per acquisition", () => {
  assert.match(source, /dueMembershipOperations\([\s\S]*?\)\[0\]/);

  assert.doesNotMatch(source, /for \(const operation of due\)/);
});

test("operation timeout is bounded by lease deadline", () => {
  assert.match(
    source,
    /startedAt \+ MEMBERSHIP_LEASE_MS - Date\.now\(\) - 5_000/,
  );

  assert.match(source, /Math\.min\(OPERATION_TIMEOUT, remaining\)/);
});

test("worker checks account before execution", () => {
  assert.match(source, /account !== accountId\(\)/);
  assert.match(source, /operationSignal\.throwIfAborted\(\)/);
});

test("worker preserves cooldown and offline guards", () => {
  assert.match(source, /readXCooldown\(account\) > Date\.now\(\)/);
  assert.match(source, /!navigator\.onLine/);
});

test("worker wakes when persisted operations change", () => {
  assert.match(
    source,
    /addEventListener\("x3:membership-outbox-changed", wake\)/,
  );
});

test("worker installation remains idempotent", () => {
  assert.match(source, /if \(installed\) return/);
});
