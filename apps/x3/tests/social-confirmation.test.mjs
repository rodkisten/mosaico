import assert from "node:assert/strict";
import test from "node:test";

import {
  createSocialConfirmation,
  socialActionFamily,
} from "../src/social-confirmation.ts";

function fixture() {
  let now = 1000;
  const gate = createSocialConfirmation(1500, () => now);

  return {
    gate,
    advance: (ms) => {
      now += ms;
    },
    accept: (account, action, target = "42") =>
      gate.accept(account, socialActionFamily(action), target, action),
  };
}

test("suppresses duplicate confirmation", () => {
  const { accept } = fixture();

  assert.equal(accept("1", "like"), true);
  assert.equal(accept("1", "like"), false);
});

test("isolates accounts", () => {
  const { accept } = fixture();

  assert.equal(accept("1", "like"), true);
  assert.equal(accept("2", "like"), true);
});

test("isolates tweets", () => {
  const { accept } = fixture();

  assert.equal(accept("1", "like", "42"), true);
  assert.equal(accept("1", "like", "43"), true);
});

test("isolates action families", () => {
  const { accept } = fixture();

  assert.equal(accept("1", "like"), true);
  assert.equal(accept("1", "retweet"), true);
  assert.equal(accept("1", "bookmark"), true);
});

for (const [positive, negative] of [
  ["like", "unlike"],
  ["retweet", "unretweet"],
  ["bookmark", "unbookmark"],
  ["add-to-list", "remove-from-list"],
]) {
  test(`preserves ${positive} reversal`, () => {
    const { accept } = fixture();

    assert.equal(accept("1", positive), true);
    assert.equal(accept("1", negative), true);
    assert.equal(accept("1", positive), true);
    assert.equal(accept("1", positive), false);
  });
}

test("expires deduplication window", () => {
  const { accept, advance } = fixture();

  assert.equal(accept("1", "like"), true);
  advance(1499);
  assert.equal(accept("1", "like"), false);
  advance(1);
  assert.equal(accept("1", "like"), true);
});

test("preserves independent list membership", () => {
  const { accept } = fixture();

  assert.equal(accept("1", "add-to-list", "10:42"), true);

  assert.equal(accept("1", "add-to-list", "11:42"), true);
});
