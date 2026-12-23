import assert from "node:assert/strict";
import { test } from "node:test";
import {
  resolveStudioListImage,
  validStudioListImage,
} from "./search-list-image.ts";

const first = "https://pbs.twimg.com/media/first.jpg";
const second = "https://pbs.twimg.com/media/second.jpg";
const third = "https://pbs.twimg.com/media/third.jpg";

test("supports all Studio image aliases", () => {
  assert.equal(resolveStudioListImage({ image_url: first }), first);

  assert.equal(resolveStudioListImage({ avatarUrl: second }), second);

  assert.equal(resolveStudioListImage({ avatar_url: third }), third);
});

test("preserves image alias priority", () => {
  assert.equal(
    resolveStudioListImage({
      image_url: first,
      avatarUrl: second,
      avatar_url: third,
    }),
    first,
  );
});

test("skips invalid primary image", () => {
  assert.equal(
    resolveStudioListImage({
      image_url: "invalid",
      avatarUrl: second,
    }),
    second,
  );
});

test("handles missing images", () => {
  assert.equal(resolveStudioListImage(), undefined);
  assert.equal(resolveStudioListImage({}), undefined);

  assert.equal(
    resolveStudioListImage({
      image_url: null,
      avatarUrl: "",
    }),
    undefined,
  );
});

test("rejects unsafe or malformed URLs", () => {
  for (const value of [
    undefined,
    null,
    "",
    "http://example.com/image.png",
    "javascript:alert(1)",
    "data:image/png;base64,AA",
    "https://",
    "https://user:pass@example.com/image.png",
    "/image.png",
  ]) {
    assert.equal(validStudioListImage(value), false);
  }
});

test("preserves external HTTPS image support", () => {
  assert.equal(validStudioListImage("https://example.com/image.png"), true);
});
