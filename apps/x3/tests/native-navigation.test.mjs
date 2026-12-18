import test from "node:test";
import assert from "node:assert/strict";
import { nativePath } from "../src/native-navigation.ts";

const origin = "https://x.com";

test("accepts native list routes", () => {
  assert.equal(
    nativePath("/i/lists/123/members", origin),
    "/i/lists/123/members",
  );
});

test("preserves native search parameters", () => {
  assert.equal(
    nativePath("/search?q=filter%3Anative_video&f=live", origin),
    "/search?q=filter%3Anative_video&f=live",
  );
});

test("normalizes same-origin absolute URLs", () => {
  assert.equal(nativePath("https://x.com/home", origin), "/home");
});

test("rejects external navigation", () => {
  assert.throws(() => nativePath("https://example.com/home", origin));
});

test("rejects executable URLs", () => {
  assert.throws(() => nativePath("javascript:alert(1)", origin));
});

test("rejects URLs containing credentials", () => {
  assert.throws(() => nativePath("https://user:pass@x.com/home", origin));
});
