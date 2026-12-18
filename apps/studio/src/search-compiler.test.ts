import assert from "node:assert/strict";
import { test } from "node:test";
import { compileSearch } from "./search-compiler.ts";
import { defaults } from "./search-defaults.ts";

const base = {
  managedListIds: defaults,
  query: "react",
  custom: "",
  extra: "",
  video: true,
  replies: false,
  reposts: false,
  lists: defaults.join(" "),
  users: "",
  likes: 0,
  shares: 0,
  comments: 0,
  since: "",
  until: "",
};

const compile = (query: string, overrides: Partial<typeof base> = {}) =>
  compileSearch({ ...base, query, ...overrides });

test("normalizes profile, tweet and list URLs", () => {
  for (const [url, prefix] of [
    ["https://x.com/example?s=21", "from:example"],
    ["https://x.com/example/status/123?s=46", "conversation_id:123"],
    ["https://x.com/i/lists/456", "list:456"],
  ]) {
    const output = compile(url);
    assert.equal(output.error, "");
    assert.ok(output.result.startsWith(prefix + " "));
  }
});

test("preserves OR groups and places managed filters last", () => {
  const output = compile("react OR vue", { custom: "typescript", likes: 10 });
  assert.equal(output.error, "");
  assert.equal(
    output.result,
    "typescript (react OR vue) min_faves:10 filter:native_video " +
      defaults.map((id) => "-list:" + id).join(" "),
  );
});

test("deduplicates global filters without removing nested terms", () => {
  const output = compile(
    "(react OR filter:native_video) filter:native_video filter:native_video",
  );
  assert.equal(output.error, "");
  assert.ok(
    output.result.startsWith(
      "(react OR filter:native_video) filter:native_video ",
    ),
  );
});

test("rejects unsupported URLs and invalid dates", () => {
  assert.ok(compile("https://example.com/test").error);
  assert.ok(
    compile("react", { since: "2026-12-18", until: "2026-12-17" }).error,
  );
});

test("rejects empty search and invalid excluded list IDs", () => {
  assert.ok(compile("").error);
  assert.ok(compile("react", { lists: "invalid" }).error);
});
