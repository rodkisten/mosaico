import assert from "node:assert/strict";
import { test } from "node:test";
import {
  appendRelayHashtag,
  isRelayHashtag,
} from "../src/relay-query-hashtag.ts";

const cases = [
  ["", "#music", "#music"],
  ["filter:videos", "#music", "filter:videos #music"],
  ["#Music", "#music", "#Music"],
  ["#music", "#art", "#music #art"],
  ["", "#música", "#música"],
  ["", "#日本語", "#日本語"],
  ["", "#2026", "#2026"],
  ["", "#hello_world", "#hello_world"],
  ["hello", "invalid", "hello"],
  ["hello", "#one two", "hello"],
  ["hello", "#", "hello"],
  ["hello", "#music!", "hello"],
  ["  hello  ", "#music", "hello #music"],
  ["#musicology", "#music", "#musicology #music"],
];

for (const [query, hashtag, expected] of cases) {
  test(`append ${JSON.stringify([query, hashtag])}`, () => {
    assert.equal(appendRelayHashtag(query, hashtag), expected);
  });
}

test("accepts Unicode letters and numbers", () => {
  assert.equal(isRelayHashtag("#música2026"), true);
});

test("rejects whitespace and punctuation", () => {
  for (const value of ["#", "#a b", "#a!", "music", "#a-b"]) {
    assert.equal(isRelayHashtag(value), false);
  }
});
