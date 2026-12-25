import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const read = (name) =>
  readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8");

test("Relay dispatch is private to social events", () => {
  const source = read("social-events.ts");

  assert.match(source, /function emitRelayIntent\(/);

  assert.doesNotMatch(source, /export function emitRelayIntent\(/);
});

test("confirmed emitter dispatches after deduplication", () => {
  const source = read("social-events.ts");

  const start = source.indexOf("export function emitSocialAction(");

  const end = source.indexOf("type RelayIntent", start);

  const emitter = source.slice(start, end);

  const accepted = emitter.indexOf("confirmation.accept(");

  const dispatched = emitter.indexOf("emitRelayIntent(action, account)");

  assert.ok(accepted >= 0);
  assert.ok(dispatched > accepted);
});

test("secondary Relay time window is absent", () => {
  const source = read("social-events.ts");

  assert.doesNotMatch(source, /recentIntents/);
  assert.doesNotMatch(source, /INTENT_WINDOW_MS/);
});

for (const name of ["network.ts", "quick-repost.ts", "social-intents.ts"]) {
  test(`${name} cannot dispatch Relay directly`, () => {
    assert.doesNotMatch(read(name), /emitRelayIntent/);
  });
}

test("network confirmation emits social action", () => {
  const source = read("network.ts");

  assert.match(source, /emitSocialAction\(\{\s*action: event.action/);
});

test("direct repost validates account before emission", () => {
  const source = read("list-api.ts");

  const start = source.indexOf("export async function setRepost(");

  const end = source.indexOf("export async function removeMember(", start);

  const repost = source.slice(start, end);

  assert.ok(start >= 0 && end > start);

  assert.match(repost, /account !== accountId\(\)/);

  assert.ok(
    repost.indexOf("account !== accountId()") <
      repost.indexOf("emitSocialAction("),
  );
});

test("quick repost owns its pending DOM marker", () => {
  const source = read("quick-repost.ts");

  assert.match(source, /dataset.x3RepostPending = busyToken/);

  assert.match(source, /dataset.x3RepostPending === busyToken/);
});
