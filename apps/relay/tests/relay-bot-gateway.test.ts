import assert from "node:assert/strict";
import test from "node:test";
import {
  checkRelayBotGateway,
  isGatewayMediaSize,
  readGatewayConfig,
  RELAY_BOT_MAX_BYTES,
} from "../src/services/relay-bot-gateway";
import { RELAY_BOT_THRESHOLD_BYTES } from "../src/services/media-transport-policy";

const env = {
  RELAY_BOT_ENABLED: "true",
  RELAY_BOT_ORIGIN: "https://relay-bot.migos.club",
  RELAY_BOT_TOKEN: "fixture-gateway-token",
  RELAY_BOT_ACCESS_CLIENT_ID: "fixture-access-client",
  RELAY_BOT_ACCESS_CLIENT_SECRET: "fixture-access-secret",
};

const healthy = {
  ok: true,
  protocol: 1,
  telegramReady: true,
  storageReady: true,
};

test("gateway is disabled by default", async () => {
  assert.deepEqual(
    await checkRelayBotGateway({}, async () => {
      throw new Error("UNEXPECTED_REQUEST");
    }),
    { available: false, reason: "DISABLED" },
  );
});

test("requires every authentication credential", () => {
  for (const key of [
    "RELAY_BOT_TOKEN",
    "RELAY_BOT_ACCESS_CLIENT_ID",
    "RELAY_BOT_ACCESS_CLIENT_SECRET",
  ]) {
    assert.equal(readGatewayConfig({ ...env, [key]: "" }), null);
  }
});

test("pins the authenticated gateway origin", () => {
  for (const origin of [
    "http://relay-bot.migos.club",
    "https://evil.example",
    "https://relay-bot.migos.club.evil.example",
    "https://user@relay-bot.migos.club",
    "https://relay-bot.migos.club:8443",
    "https://relay-bot.migos.club/send",
    "https://relay-bot.migos.club/?token=abc",
  ]) {
    assert.equal(readGatewayConfig({ ...env, RELAY_BOT_ORIGIN: origin }), null);
  }

  assert.ok(readGatewayConfig(env));
});

test("only accepts media above the Worker threshold", () => {
  assert.equal(isGatewayMediaSize(RELAY_BOT_THRESHOLD_BYTES), false);
  assert.equal(isGatewayMediaSize(RELAY_BOT_THRESHOLD_BYTES + 1), true);
  assert.equal(isGatewayMediaSize(RELAY_BOT_MAX_BYTES), true);
  assert.equal(isGatewayMediaSize(RELAY_BOT_MAX_BYTES + 1), false);
  assert.equal(isGatewayMediaSize(NaN), false);
  assert.equal(isGatewayMediaSize(Infinity), false);
  assert.equal(isGatewayMediaSize(-1), false);
});

test("health uses both authentication layers without redirects", async () => {
  let calls = 0;

  const result = await checkRelayBotGateway(env, async (input, init) => {
    calls++;

    assert.equal(String(input), "https://relay-bot.migos.club/v1/health");

    assert.equal(init?.method, "GET");
    assert.equal(init?.redirect, "manual");

    const headers = new Headers(init?.headers);

    assert.equal(headers.get("authorization"), `Bearer ${env.RELAY_BOT_TOKEN}`);

    assert.equal(
      headers.get("cf-access-client-id"),
      env.RELAY_BOT_ACCESS_CLIENT_ID,
    );

    assert.equal(
      headers.get("cf-access-client-secret"),
      env.RELAY_BOT_ACCESS_CLIENT_SECRET,
    );

    return Response.json(healthy);
  });

  assert.equal(calls, 1);
  assert.deepEqual(result, { available: true, protocol: 1 });
});

test("does not accept redirects or unauthorized responses", async () => {
  for (const status of [301, 302, 401, 403, 429, 503]) {
    assert.deepEqual(
      await checkRelayBotGateway(
        env,
        async () => new Response(null, { status }),
      ),
      { available: false, reason: "UNAVAILABLE" },
    );
  }
});

test("requires Telegram and storage readiness", async () => {
  for (const body of [
    {},
    { ...healthy, protocol: 2 },
    { ...healthy, telegramReady: false },
    { ...healthy, storageReady: false },
  ]) {
    assert.deepEqual(
      await checkRelayBotGateway(env, async () => Response.json(body)),
      { available: false, reason: "CONTRACT_INVALID" },
    );
  }
});

test("rejects malformed and oversized health responses", async () => {
  for (const body of [
    "{",
    JSON.stringify({ ...healthy, extra: "x".repeat(5000) }),
  ]) {
    assert.deepEqual(
      await checkRelayBotGateway(
        env,
        async () =>
          new Response(body, {
            headers: { "content-type": "application/json" },
          }),
      ),
      { available: false, reason: "CONTRACT_INVALID" },
    );
  }
});

test("sanitizes network errors", async () => {
  assert.deepEqual(
    await checkRelayBotGateway(env, async () => {
      throw new Error("sensitive transport diagnostic");
    }),
    { available: false, reason: "UNAVAILABLE" },
  );
});
