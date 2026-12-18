import test from "node:test";
import assert from "node:assert/strict";
import { frecency, recordUsage } from "../src/frecency.ts";

test("unused lists have zero score", () =>
  assert.equal(frecency(undefined), 0));
test("confirmed uses accumulate and decay", () => {
  const now = 1_800_000_000_000;
  const first = recordUsage(undefined, now);
  const second = recordUsage(first, now);
  assert.equal(second.count, 2);
  assert.ok(frecency(second, now) > frecency(first, now));
  assert.ok(frecency(second, now + 86400000) < frecency(second, now));
});
test("clock rollback does not amplify usage", () => {
  const first = recordUsage(undefined, 1000);
  const second = recordUsage(first, 500);
  assert.equal(second.lastUsed, 1000);
  assert.equal(second.weight, 2);
});

test("matches XStudio fourteen-day half-life", () => {
  const now = 1_800_000_000_000;
  assert.equal(frecency(recordUsage(undefined, now), now + 14 * 86400000), 0.5);
});
