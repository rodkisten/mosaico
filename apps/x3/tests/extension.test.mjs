import assert from "node:assert/strict";
import { test } from "node:test";
import { run } from "../extension/index.mjs";
import { loadCatalog, validateCatalog } from "../extension/catalog.mjs";
import { channelIdentity } from "../release/identity.mjs";

async function invoke(...args) {
  const stdout = [];
  const stderr = [];

  const code = await run(args, {
    log: (value) => stdout.push(value),
    error: (value) => stderr.push(value),
  });

  return { code, stdout, stderr };
}

test("extension exposes discoverable commands", async () => {
  const result = await invoke("--describe");

  assert.equal(result.code, 0);

  const manifest = JSON.parse(result.stdout[0]);

  assert.equal(manifest.name, "x3");
  assert.ok(
    manifest.commands.some((command) => command.name === "channels verify"),
  );
});

test("extension help works without network", async () => {
  const result = await invoke("--help");

  assert.equal(result.code, 0);
  assert.match(result.stdout[0], /channels verify/);
});

test("extension resolves Stable identity", async () => {
  const result = await invoke("info", "main", "--json");

  assert.equal(result.code, 0);

  assert.deepEqual(JSON.parse(result.stdout[0]), channelIdentity("main"));
});

test("extension preserves experimental branch identity", async () => {
  const branch = "feat/X3-extension";

  const result = await invoke("url", branch);

  assert.equal(result.code, 0);
  assert.equal(result.stdout[0], channelIdentity(branch).downloadUrl);
});

test("extension creates channel selection URL", async () => {
  const branch = "feat/x3-extension";

  const result = await invoke("open", branch);
  const url = new URL(result.stdout[0]);

  assert.equal(result.code, 0);
  assert.equal(url.origin, "https://x.com");
  assert.equal(url.searchParams.get("x3-channel"), branch);
});

test("extension returns structured errors", async () => {
  const result = await invoke("info", "x3-releases", "--json");

  assert.equal(result.code, 1);
  assert.equal(result.stdout.length, 0);
  assert.equal(JSON.parse(result.stderr[0]).status, "error");
});

test("extension rejects unknown commands", async () => {
  const result = await invoke("unknown");

  assert.equal(result.code, 1);
});

test("extension rejects extra arguments", async () => {
  const result = await invoke("info", "main", "extra");

  assert.equal(result.code, 1);
});

test("catalog supports unpublished registry", async () => {
  const result = await loadCatalog(async () => null);

  assert.equal(result.status, "awaiting-first-release");
  assert.deepEqual(result.channels, []);
});

test("catalog rejects foreign artifact URLs", () => {
  const channel = {
    ...channelIdentity("main"),
    version: "0.1.94",
    downloadUrl: "https://example.com/script.user.js",
  };

  assert.throws(() =>
    validateCatalog({
      schema: 1,
      globalVersion: "0.1.94",
      channels: [channel],
    }),
  );
});

test("catalog rejects duplicate channel identities", () => {
  const channel = {
    ...channelIdentity("main"),
    version: "0.1.94",
  };

  assert.throws(() =>
    validateCatalog({
      schema: 1,
      globalVersion: "0.1.94",
      channels: [channel, channel],
    }),
  );
});
