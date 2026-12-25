import assert from "node:assert/strict";
import test from "node:test";
import { nativeHashtag } from "../src/native-hashtag-identity.ts";

const cases = [
  ["#Brasil", "/hashtag/Brasil", "#Brasil"],
  ["#Brasil", "/search?q=%23Brasil", "#Brasil"],
  ["#Brasil", "/search?q=%23BRASIL", "#Brasil"],
  ["#Café", "/hashtag/Caf%C3%A9", "#Café"],
  ["#日本語", "/search?q=%23日本語", "#日本語"],
  [" #Garden ", "/hashtag/Garden", "#Garden"],
  ["#One", "/hashtag/Two", null],
  ["#One", "/search?q=%23One+filter:videos", null],
  ["#One", "https://example.com/hashtag/One", null],
  ["#One", "javascript:alert(1)", null],
  ["#One", "https://x.com:8080/hashtag/One", null],
  ["#One", "https://user@x.com/hashtag/One", null],
  ["#One", "/hashtag/%ZZ", null],
  ["One", "/hashtag/One", null],
  ["#One #Two", "/hashtag/One", null],
  ["#One", "/rod/status/123", null],
];

for (const [label, href, expected] of cases) {
  test(JSON.stringify([label, href]), () => {
    assert.equal(nativeHashtag(label, href), expected);
  });
}
