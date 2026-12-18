import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_TIMELINE,
  timelineQuery,
  timelineUrl,
  normalizeTimeline,
} from "../src/timeline.ts";

test("preserves default video timeline", () => {
  assert.equal(
    timelineQuery("123"),
    "list:123 filter:native_video -filter:retweets -filter:replies",
  );
});

test("supports removing every optional filter", () => {
  assert.equal(
    timelineQuery("123", {
      video: false,
      reposts: true,
      replies: true,
      latest: true,
    }),
    "list:123",
  );
});

test("rejects query injection through list identity", () => {
  assert.throws(() => timelineQuery("123 from:someone"));
});

test("latest timeline uses native live search", () => {
  const url = new URL(timelineUrl("123"), "https://x.com");
  assert.equal(url.searchParams.get("f"), "live");
  assert.equal(url.searchParams.get("q"), timelineQuery("123"));
});

test("top timeline omits live filter", () => {
  const url = new URL(
    timelineUrl("123", {
      ...DEFAULT_TIMELINE,
      latest: false,
    }),
    "https://x.com",
  );
  assert.equal(url.searchParams.has("f"), false);
});

test("normalizes malformed persisted preferences", () => {
  assert.deepEqual(
    normalizeTimeline({
      video: "false",
      reposts: true,
      latest: null,
    }),
    {
      video: true,
      reposts: true,
      replies: false,
      latest: true,
    },
  );
});
