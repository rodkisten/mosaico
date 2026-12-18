import test from "node:test";
import assert from "node:assert/strict";
import { validListImage, findListImage } from "../src/list-image.ts";

const banner = "https://pbs.twimg.com/list_banner_img/123/banner.jpg";

test("accepts native list artwork", () => {
  assert.equal(validListImage(banner), true);
});

test("accepts native media artwork", () => {
  assert.equal(validListImage("https://pbs.twimg.com/media/test.jpg"), true);
});

test("rejects member avatars as list artwork", () => {
  assert.equal(
    validListImage("https://pbs.twimg.com/profile_images/123/a.jpg"),
    false,
  );
});

test("rejects external origins and non-HTTPS artwork", () => {
  assert.equal(validListImage("https://example.com/media/test.jpg"), false);
  assert.equal(validListImage("http://pbs.twimg.com/media/test.jpg"), false);
});

test("extracts nested native banner artwork", () => {
  assert.equal(
    findListImage({
      result: { media_info: { original_img_url: banner } },
    }),
    banner,
  );
});

test("missing artwork does not produce a fabricated image", () => {
  assert.equal(findListImage({ result: {} }), undefined);
});
