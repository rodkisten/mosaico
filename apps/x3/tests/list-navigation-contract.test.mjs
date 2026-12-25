import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (name) =>
  readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8");

test("shell route retains account-scoped storage", () => {
  const source = read("shell-router.ts");

  assert.match(source, /routeStorage\.read\(routeKey\(owner\)\)/);
  assert.match(source, /routeStorage\.write\(routeKey\(owner\)/);
  assert.match(source, /"x3:shell-route:" \+ owner/);
});

test("launcher retains primary action and list shortcut", () => {
  const source = read("LaunchButton.tsx");

  assert.match(source, /onOpen\(\)/);
  assert.match(source, /onClick=\{onOpenLists\}/);
  assert.match(source, /suppressClick\.current/);
});

test("list shortcut respects manager availability", () => {
  const source = read("main.tsx");

  assert.match(source, /onOpenLists=\{\s*manager/);
});

test("catalog checks account after network response", () => {
  const source = read("list-api.ts");
  const start = source.indexOf("async function relayLists(");
  const end = source.indexOf("async function fetchRelayUsers(", start);
  assert.ok(start >= 0 && end > start);

  const provider = source.slice(start, end);

  assert.match(
    provider,
    /signal\.throwIfAborted\(\);\s*if \(account !== accountId\(\)\)[\s\S]*?const page = parseRelayLists/,
  );
});
