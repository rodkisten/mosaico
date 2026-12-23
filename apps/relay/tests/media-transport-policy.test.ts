import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  RELAY_BOT_THRESHOLD_BYTES,
  selectMediaTransport,
} from "../src/services/media-transport-policy";

const LIMIT = RELAY_BOT_THRESHOLD_BYTES;

describe("media transport policy", () => {
  it("uses the existing 50 MiB protocol boundary", () => {
    assert.equal(LIMIT, 52_428_800);
  });

  it("keeps one byte below the boundary on the Worker", () => {
    assert.deepEqual(
      selectMediaTransport({
        verifiedBytes: LIMIT - 1,
        relayBotAvailable: true,
      }),
      {
        transport: "worker",
        bytes: LIMIT - 1,
      },
    );
  });

  it("keeps exactly 50 MiB on the Worker", () => {
    assert.deepEqual(
      selectMediaTransport({
        verifiedBytes: LIMIT,
        relayBotAvailable: true,
      }),
      {
        transport: "worker",
        bytes: LIMIT,
      },
    );
  });

  it("routes one byte above the boundary to the bot", () => {
    assert.deepEqual(
      selectMediaTransport({
        verifiedBytes: LIMIT + 1,
        relayBotAvailable: true,
      }),
      {
        transport: "relay-bot",
        bytes: LIMIT + 1,
      },
    );
  });

  it("blocks oversized media when the bot is unavailable", () => {
    assert.deepEqual(
      selectMediaTransport({
        verifiedBytes: LIMIT + 1,
        relayBotAvailable: false,
      }),
      {
        transport: "blocked",
        reason: "RELAY_BOT_UNAVAILABLE",
      },
    );
  });

  it("does not require the bot for smaller media", () => {
    assert.deepEqual(
      selectMediaTransport({
        verifiedBytes: 1024,
        relayBotAvailable: false,
      }),
      {
        transport: "worker",
        bytes: 1024,
      },
    );
  });

  it("blocks unknown sizes regardless of bot availability", () => {
    for (const relayBotAvailable of [true, false]) {
      assert.deepEqual(selectMediaTransport({ relayBotAvailable }), {
        transport: "blocked",
        reason: "SIZE_UNKNOWN",
      });
    }
  });

  it("rejects invalid byte counts", () => {
    for (const bytes of [
      0,
      -1,
      0.5,
      NaN,
      Infinity,
      -Infinity,
      Number.MAX_SAFE_INTEGER + 1,
    ]) {
      assert.deepEqual(
        selectMediaTransport({
          verifiedBytes: bytes,
          relayBotAvailable: true,
        }),
        {
          transport: "blocked",
          reason: "SIZE_INVALID",
        },
      );
    }
  });

  it("accepts independently observed sizes", () => {
    assert.deepEqual(
      selectMediaTransport({
        observedBytes: LIMIT + 1,
        relayBotAvailable: true,
      }),
      {
        transport: "relay-bot",
        bytes: LIMIT + 1,
      },
    );
  });

  it("accepts consistent size evidence", () => {
    assert.deepEqual(
      selectMediaTransport({
        verifiedBytes: LIMIT,
        observedBytes: LIMIT,
        relayBotAvailable: true,
      }),
      {
        transport: "worker",
        bytes: LIMIT,
      },
    );
  });

  it("blocks conflicting size evidence", () => {
    assert.deepEqual(
      selectMediaTransport({
        verifiedBytes: LIMIT,
        observedBytes: LIMIT + 1,
        relayBotAvailable: true,
      }),
      {
        transport: "blocked",
        reason: "SIZE_CONFLICT",
      },
    );
  });

  it("does not ignore invalid observed sizes", () => {
    assert.deepEqual(
      selectMediaTransport({
        verifiedBytes: LIMIT,
        observedBytes: NaN,
        relayBotAvailable: true,
      }),
      {
        transport: "blocked",
        reason: "SIZE_INVALID",
      },
    );
  });
});
