import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

function source(name) {
  return readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8");
}

test("native capture and repost share tweet identity", () => {
  for (const file of ["social-intents.ts", "quick-repost.ts"]) {
    assert.match(source(file), /from "\.\/tweet-identity"/);

    assert.match(source(file), /resolveIntentTweetId\(button\)/);
  }
});

test("tweet identity rejects ambiguous and nested tweets", () => {
  const code = source("tweet-identity.ts");

  assert.match(code, /ids\.size === 1/);
  assert.match(code, /link\.closest\(X_SELECTORS\.tweet\) !== article/);
});

test("repost intent precedes network confirmation", () => {
  const code = source("quick-repost.ts");

  assert.ok(
    code.indexOf("if (repost) emitRelayIntent") <
      code.indexOf("void setRepost("),
  );

  assert.match(code, /pending\.has\(key\)/);
  assert.match(code, /pending\.set\(key, controller\)/);
  assert.match(code, /pending\.delete\(key\)/);
});

test("repost protects stale account and recycled DOM", () => {
  const code = source("quick-repost.ts");

  assert.match(code, /accountId\(\) === account/);
  assert.match(code, /button\.isConnected/);
  assert.match(code, /resolveIntentTweetId\(button\) === id/);
  assert.match(code, /if \(!isCurrent\(\)\) return/);
});

test("native repost menu is not a relay intent", () => {
  assert.match(
    source("social-intents.ts"),
    /if \(action === "retweet"\) return/,
  );
});
