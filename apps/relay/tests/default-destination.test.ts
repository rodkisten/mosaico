import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { handleDefaultDestination } from "../src/routes/default-destination.ts";
import { routeRequest } from "../src/app/router.ts";
import type { Env } from "../src/types";

describe("Relay default destination", () => {
  it("prefers the effective primary configuration", async () => {
    const response = handleDefaultDestination({
      TELEGRAM_CHAT_ID: "-100123:42",
      TELEGRAM_CHANNEL_ID: "-100456",
    } as Env);

    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.deepEqual(await response.json(), {
      ok: true,
      destinationId: "-100123:42",
    });
  });

  it("supports the secondary configuration", async () => {
    const response = handleDefaultDestination({
      TELEGRAM_CHANNEL_ID: "-100456",
    } as Env);

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      ok: true,
      destinationId: "-100456",
    });
  });

  for (const value of ["", "default", "@channel", "-100123:0"]) {
    it(`rejects unresolved destination ${value}`, async () => {
      const response = handleDefaultDestination({
        TELEGRAM_CHAT_ID: value,
      } as Env);

      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), {
        ok: false,
        error: "DEFAULT_DESTINATION_UNAVAILABLE",
      });
    });
  }

  it("requires authorization at the actual router", async () => {
    const env = {
      RELAY_TOKEN: "fixture-relay-token",
      TELEGRAM_CHAT_ID: "-100123:42",
    } as Env;

    const response = await routeRequest(
      new Request("https://relay.internal/relay/destination/default"),
      env,
    );

    assert.equal(response.status, 401);

    const payload = await response.text();

    assert.equal(payload.includes("-100123:42"), false);
  });

  it("resolves the default through the authenticated router", async () => {
    const env = {
      RELAY_TOKEN: "fixture-relay-token",
      TELEGRAM_CHAT_ID: "-100123:42",
    } as Env;

    const response = await routeRequest(
      new Request("https://relay.internal/relay/destination/default", {
        headers: {
          Authorization: "Bearer fixture-relay-token",
        },
      }),
      env,
    );

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      ok: true,
      destinationId: "-100123:42",
    });
  });
});
