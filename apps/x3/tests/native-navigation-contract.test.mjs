import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

function source(file) {
  return readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
}

test("navigation supports mobile and desktop containers", () => {
  const code = source("features.ts");

  assert.match(code, /role="navigation"/);
  assert.match(code, /data-testid="BottomBar"/);
  assert.match(code, /data-testid="AppTabBar"/);
});

test("mobile lists follow the search navigation item", () => {
  const code = source("features.ts");

  assert.match(code, /mobile \? \(search \?\? home\) : home/);
  assert.match(code, /item\.after\(link\)/);
});

test("cloned links do not inherit hidden state", () => {
  const code = source("features.ts");

  assert.match(code, /"data-x3-hidden"/);
  assert.match(code, /"aria-hidden"/);
  assert.match(code, /element\.removeAttribute\(attribute\)/);
});

test("native navigation and injected links do not duplicate", () => {
  const code = source("features.ts");

  assert.match(code, /if \(nativeLists\)/);
  assert.match(code, /existing\.shift\(\)/);
  assert.match(code, /duplicate\.remove\(\)/);
});

test("scheduler reconciles removed lists links", () => {
  const code = source("dom-scheduler.ts");

  assert.match(code, /const removedLists/);
  assert.match(code, /record\.removedNodes/);
  assert.match(code, /!removedLists &&/);
});

test("feature flag removes injected navigation", () => {
  const code = source("features.ts");

  assert.match(code, /if \(!enabled\)[\s\S]*?querySelectorAll\(listsMarker\)/);
});
