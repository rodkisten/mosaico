import assert from "node:assert/strict";
import { test } from "node:test";

import {
  RelayHttpError,
  parseRetryAfter,
  relayRetryAt,
} from "../src/relay-retry.ts";

const now = 1800000000000;

test("preserves HTTP error metadata", () => {
  const error = new RelayHttpError("Rate limited", 429, now + 120000);

  assert.ok(error instanceof Error);
  assert.equal(error.name, "RelayHttpError");
  assert.equal(error.status, 429);
  assert.equal(error.retryAfter, now + 120000);
});

test("parses Retry-After seconds", () => {
  assert.equal(parseRetryAfter("Retry-After: 120\r\n", now), now + 120000);
});

test("parses Retry-After HTTP date", () => {
  const date = new Date(now + 120000).toUTCString();

  assert.equal(parseRetryAfter(`Retry-After: ${date}`, now), now + 120000);
});

test("handles missing and invalid headers", () => {
  assert.equal(parseRetryAfter("", now), undefined);

  assert.equal(parseRetryAfter("Retry-After: invalid", now), undefined);
});

test("handles case-insensitive headers", () => {
  assert.equal(parseRetryAfter("retry-after: 30\r\n", now), now + 30000);
});

test("applies network backoff", () => {
  assert.equal(relayRetryAt(Error("offline"), 0, now, 0), now + 5000);
});

test("applies exponential backoff", () => {
  assert.equal(relayRetryAt(Error("offline"), 3, now, 0), now + 40000);
});

test("caps exponential backoff", () => {
  assert.equal(relayRetryAt(Error("offline"), 100, now, 0), now + 900000);
});

test("applies rate limit minimum", () => {
  assert.equal(
    relayRetryAt(new RelayHttpError("Rate limited", 429), 0, now, 0),
    now + 60000,
  );
});

test("respects longer server cooldown", () => {
  assert.equal(
    relayRetryAt(
      new RelayHttpError("Rate limited", 429, now + 3600000),
      0,
      now,
      0,
    ),
    now + 3600000,
  );
});

test("protects against authentication failures", () => {
  for (const status of [401, 403]) {
    assert.equal(
      relayRetryAt(new RelayHttpError("Unauthorized", status), 0, now, 0),
      now + 900000,
    );
  }
});

test("applies client error cooldown", () => {
  assert.equal(
    relayRetryAt(new RelayHttpError("Not found", 404), 0, now, 0),
    now + 300000,
  );
});

test("applies jitter", () => {
  assert.equal(relayRetryAt(Error("offline"), 0, now, 0.5), now + 6500);
});
