import assert from "node:assert/strict";
import { accessSync, constants, readFileSync } from "node:fs";
import { test } from "node:test";

const directory = new URL("../extension/", import.meta.url);

const manifest = JSON.parse(
  readFileSync(new URL("orb.plugin.json", directory), "utf8"),
);

test("manifest follows Orb plugin protocol v1", () => {
  assert.equal(manifest.apiVersion, "orb.dev/v1");
  assert.equal(manifest.kind, "Plugin");
  assert.equal(manifest.name, "x3");
  assert.equal(manifest.compatibility.protocol, 1);
});

test("manifest delegates arguments to the ESM CLI", () => {
  assert.equal(manifest.extensions.rootArgumentsDelegated, true);

  assert.equal(manifest.entrypoint, "index.mjs");
});

test("manifest entrypoint is executable", () => {
  accessSync(new URL(manifest.entrypoint, directory), constants.X_OK);
});
