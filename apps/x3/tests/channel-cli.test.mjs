import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { channelIdentity } from "../release/identity.mjs";

const cli = fileURLToPath(new URL("../release/channels.mjs", import.meta.url));

function run(...args) {
  return execFileSync(process.execPath, [cli, ...args], {
    encoding: "utf8",
  }).trim();
}

test("CLI resolves Stable identity", () => {
  assert.deepEqual(JSON.parse(run("info", "main")), channelIdentity("main"));
});

test("CLI resolves experimental installation URL", () => {
  const branch = "feat/x3-dual-channel";

  assert.equal(run("url", branch), channelIdentity(branch).downloadUrl);
});

test("CLI preserves branch in tab selection URL", () => {
  const branch = "feat/X3-test";

  const url = new URL(run("open", branch));

  assert.equal(url.origin, "https://x.com");

  assert.equal(url.searchParams.get("x3-channel"), branch);
});

test("CLI rejects unrelated branches", () => {
  assert.throws(() => run("url", "feat/unrelated"));
});

test("CLI rejects registry as executable channel", () => {
  assert.throws(() => run("url", "x3-releases"));
});
