import test from "node:test";
import assert from "node:assert/strict";
import {
  xRateLimitUntil,
  readXCooldown,
  deferXCooldown,
} from "../src/x-rate-limit.ts";

test("429 respects retry-after and reset, never under minimum safety delay", () => {
  const now = 1000000;
  assert.equal(xRateLimitUntil(429, null, null, "60", now), now + 300000);
  assert.equal(xRateLimitUntil(429, "0", "2000", "60", now), 2001000);
  assert.equal(xRateLimitUntil(429, null, null, "720", now), now + 720000);
  assert.equal(
    xRateLimitUntil(429, null, null, new Date(now + 600000).toUTCString(), now),
    now + 600000,
  );
});

test("successful exhausted response honors reset; ordinary response does not block", () => {
  assert.equal(xRateLimitUntil(200, "0", "2000", null, 1000000), 2001000);
  assert.equal(xRateLimitUntil(200, "1", "2000", null, 1000000), 0);
  assert.equal(xRateLimitUntil(200, "0", "invalid", null, 1000000), 0);
});

test("cooldown is durable and isolated by account", () => {
  const data = new Map();
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key) => data.get(key),
      setItem: (key, value) => data.set(key, value),
    },
  });
  try {
    deferXCooldown("1001", 9000000);
    deferXCooldown("1001", 1000000);
    assert.equal(readXCooldown("1001"), 9000000);
    assert.equal(data.get("x3:x-rate-limit:1001"), "9000000");
    assert.equal(readXCooldown("1002"), 0);
    data.set("x3:x-rate-limit:1002", "8000000");
    assert.equal(readXCooldown("1002"), 8000000);
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  }
});
