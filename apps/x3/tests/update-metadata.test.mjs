import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { transformSync } from "esbuild";

const source = readFileSync(
  new URL("../src/update-metadata.ts", import.meta.url),
  "utf8",
);

const { code } = transformSync(source, {
  loader: "ts",
  format: "esm",
});

const { isNewerVersion, parseUpdateMetadata } = await import(
  "data:text/javascript;base64," + Buffer.from(code).toString("base64")
);

const stable = "club.migos.x3";
const experimental = "club.migos.x3.experimental";

function metadata(version = "0.1.94", namespace = stable) {
  return [
    "// ==UserScript==",
    "// @name X3",
    `// @version ${version}`,
    `// @namespace ${namespace}`,
    "// ==/UserScript==",
  ].join("\n");
}

test("accepts stable metadata", () => {
  assert.deepEqual(parseUpdateMetadata(metadata(), stable), {
    version: "0.1.94",
    namespace: stable,
  });
});

test("accepts experimental metadata", () => {
  assert.deepEqual(
    parseUpdateMetadata(metadata("0.1.95", experimental), experimental),
    {
      version: "0.1.95",
      namespace: experimental,
    },
  );
});

test("rejects cross-channel updates", () => {
  assert.equal(parseUpdateMetadata(metadata(), experimental), null);
});

test("supports CRLF metadata", () => {
  assert.ok(parseUpdateMetadata(metadata().replaceAll("\n", "\r\n"), stable));
});

test("rejects missing namespace", () => {
  assert.equal(
    parseUpdateMetadata(
      metadata().replace("// @namespace " + stable, ""),
      stable,
    ),
    null,
  );
});

test("rejects duplicate namespaces", () => {
  assert.equal(
    parseUpdateMetadata(
      metadata().replace(
        "// ==/UserScript==",
        `// @namespace ${stable}\n// ==/UserScript==`,
      ),
      stable,
    ),
    null,
  );
});

test("rejects duplicate versions", () => {
  assert.equal(
    parseUpdateMetadata(
      metadata().replace(
        "// ==/UserScript==",
        "// @version 0.1.999\n// ==/UserScript==",
      ),
      stable,
    ),
    null,
  );
});

test("rejects invalid versions", () => {
  for (const version of ["dev-0.1.94", "0.1.94-beta", "0.1", "0.1.094"]) {
    assert.equal(parseUpdateMetadata(metadata(version), stable), null);
  }
});

test("rejects missing metadata header", () => {
  assert.equal(
    parseUpdateMetadata("// @version 0.1.94\n// @namespace " + stable, stable),
    null,
  );
});

test("rejects oversized metadata", () => {
  assert.equal(
    parseUpdateMetadata(metadata() + "x".repeat(65536), stable),
    null,
  );
});

test("global versions compare numerically", () => {
  assert.ok(isNewerVersion("0.1.100", "0.1.99"));
  assert.ok(isNewerVersion("0.2.0", "0.1.999"));
  assert.ok(isNewerVersion("1.0.0", "0.999.999"));
});

test("rejects equal and older versions", () => {
  assert.equal(isNewerVersion("0.1.94", "0.1.94"), false);

  assert.equal(isNewerVersion("0.1.93", "0.1.94"), false);
});

test("supports large global version counters", () => {
  assert.ok(isNewerVersion("0.1.9007199254740993", "0.1.9007199254740992"));
});
