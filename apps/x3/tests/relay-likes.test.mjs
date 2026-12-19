import test from "node:test";
import assert from "node:assert/strict";
import { isPersonalLikesRoute } from "../src/relay-likes.ts";

test("recognizes native personal likes routes", () => {
  for (const path of ["/i/likes", "/i/history/likes", "/i/bookmarks/likes"]) {
    assert.equal(isPersonalLikesRoute(path), true);
  }
});

test("recognizes selected mobile history likes tab", () => {
  assert.equal(isPersonalLikesRoute("/i/history", "Curtidas"), true);
  assert.equal(isPersonalLikesRoute("/i/bookmarks", "Likes"), true);
});

test("rejects bookmarks and unrelated timelines", () => {
  assert.equal(isPersonalLikesRoute("/i/history", "Itens Salvos"), false);
  assert.equal(isPersonalLikesRoute("/i/bookmarks"), false);
  assert.equal(isPersonalLikesRoute("/other/likes", "Curtidas"), false);
  assert.equal(isPersonalLikesRoute("/home", "Likes"), false);
});
