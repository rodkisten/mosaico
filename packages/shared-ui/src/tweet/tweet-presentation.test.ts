import assert from "node:assert/strict";
import test from "node:test";

import { presentTweet } from "./tweet-presentation.ts";

test("compacts repeated whitespace", () => {
  const result = presentTweet("Hello\n\n\nworld   again\t today");

  assert.equal(result.body, "Hello world again today");
});

test("preserves the original source", () => {
  const original = "Hello\n\n#Brasil";

  assert.equal(presentTweet(original).original, original);
});

test("extracts sequential hashtags", () => {
  const result = presentTweet("Hello #Brasil #Minas #Café");

  assert.equal(result.body, "Hello");

  assert.deepEqual(result.hashtags, ["#Brasil", "#Minas", "#Café"]);
});

test("deduplicates hashtags case insensitively", () => {
  const result = presentTweet("#Brasil #BRASIL #brasil");

  assert.deepEqual(result.hashtags, ["#Brasil"]);
});

test("deduplicates canonically equivalent hashtags", () => {
  const result = presentTweet("#Café #Cafe\u0301");

  assert.deepEqual(result.hashtags, ["#Café"]);
});

test("supports Unicode hashtags", () => {
  const result = presentTweet("#日本語 #SãoPaulo #العربية #東京2026");

  assert.equal(result.hashtags.length, 4);
  assert.equal(result.body, "");
});

test("preserves URL fragments", () => {
  const result = presentTweet("https://example.com/page#section #Brasil");

  assert.equal(result.body, "https://example.com/page#section");

  assert.deepEqual(result.hashtags, ["#Brasil"]);
});

test("preserves URLs containing multiple hash symbols", () => {
  const url = "https://example.com/#one#two";

  assert.equal(presentTweet(url).body, url);
  assert.deepEqual(presentTweet(url).hashtags, []);
});

test("preserves www URL fragments", () => {
  const result = presentTweet("www.example.com/#fragment #News");

  assert.equal(result.body, "www.example.com/#fragment");
  assert.deepEqual(result.hashtags, ["#News"]);
});

test("does not extract embedded hash characters", () => {
  const result = presentTweet("abc#def C#");

  assert.equal(result.body, "abc#def C#");
  assert.deepEqual(result.hashtags, []);
});

test("preserves emoji and mentions", () => {
  const result = presentTweet("🌻 Hello @rod #Garden");

  assert.equal(result.body, "🌻 Hello @rod");
});

test("supports hashtag-only posts", () => {
  const result = presentTweet("#One #Two");

  assert.equal(result.body, "");
  assert.deepEqual(result.hashtags, ["#One", "#Two"]);
});

test("handles empty posts", () => {
  assert.deepEqual(presentTweet(""), {
    original: "",
    body: "",
    hashtags: [],
  });
});

test("does not mutate source data", () => {
  const source = Object.freeze({
    text: "Hello\n#Garden",
  });

  presentTweet(source.text);

  assert.equal(source.text, "Hello\n#Garden");
});

test("preserves the order of unique hashtags", () => {
  const result = presentTweet("#Zebra #Apple #ZEBRA #Banana");

  assert.deepEqual(result.hashtags, ["#Zebra", "#Apple", "#Banana"]);
});

test("preserves surrounding punctuation", () => {
  const result = presentTweet("Hello (#Garden), world!");

  assert.equal(result.body, "Hello (), world!");
  assert.deepEqual(result.hashtags, ["#Garden"]);
});
