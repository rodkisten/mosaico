import test from "node:test";
import assert from "node:assert/strict";
import { resolveXDestination } from "./x-destination.ts";

test("resolves profile and tweet destinations", () => {
  assert.equal(
    resolveXDestination("@example").app,
    "twitter://user?screen_name=example",
  );
  assert.equal(
    resolveXDestination("https://x.com/i/web/status/123").app,
    "twitter://status?id=123",
  );
});

test("encodes hashtags and search queries", () => {
  assert.equal(
    resolveXDestination("#Natal").app,
    "twitter://search?query=%23Natal",
  );
  assert.equal(
    resolveXDestination("https://x.com/search?q=a%20b").app,
    "twitter://search?query=a%20b",
  );
});

test("rejects unsafe and unrelated destinations", () => {
  for (const value of [
    "javascript:alert(1)",
    "https://x.com.example.org/test",
    "https://user@x.com/test",
    "https://x.com:444/test",
  ]) {
    assert.equal(resolveXDestination(value), null);
  }
});

test("does not invent native list or reserved route schemes", () => {
  assert.equal(resolveXDestination("https://x.com/i/lists/123").app, null);
  assert.equal(resolveXDestination("https://x.com/settings").app, null);
});
