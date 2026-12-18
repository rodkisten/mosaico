import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildSync } from "esbuild";
import { channelIdentity } from "../release/identity.mjs";

const directory = mkdtempSync(join(tmpdir(), "x3-catalog-test-"));

const output = join(directory, "catalog.mjs");

buildSync({
  entryPoints: [
    fileURLToPath(new URL("../src/channel-catalog.ts", import.meta.url)),
  ],
  outfile: output,
  bundle: true,
  platform: "node",
  format: "esm",
  sourcemap: "inline",
});

const { parseCatalog } = await import(pathToFileURL(output).href);

after(() => {
  rmSync(directory, {
    recursive: true,
    force: true,
  });
});

function channel(branch, version = "0.1.94") {
  return {
    ...channelIdentity(branch),
    version,
    publishedAt: "2026-12-18T12:00:00Z",
  };
}

function catalog(channels) {
  return JSON.stringify({
    schema: 1,
    globalVersion: "0.1.100",
    channels,
  });
}

test("accepts and sorts independent channels", () => {
  const result = parseCatalog(
    catalog([channel("feat/x3-test"), channel("main")]),
  );

  assert.equal(result.channels[0].id, "stable");
  assert.equal(result.channels.length, 2);
});

test("accepts an empty catalog", () => {
  assert.deepEqual(parseCatalog(catalog([])).channels, []);
});

test("rejects duplicate channels", () => {
  assert.throws(() =>
    parseCatalog(catalog([channel("main"), channel("main")])),
  );
});

test("rejects arbitrary installation URLs", () => {
  assert.throws(() =>
    parseCatalog(
      catalog([
        {
          ...channel("feat/x3-test"),
          downloadUrl: "https://example.org/script.user.js",
        },
      ]),
    ),
  );
});

test("rejects executable URLs", () => {
  assert.throws(() =>
    parseCatalog(
      catalog([
        {
          ...channel("main"),
          downloadUrl: "javascript:alert(1)",
        },
      ]),
    ),
  );
});

test("rejects versions above global counter", () => {
  assert.throws(() => parseCatalog(catalog([channel("main", "0.1.101")])));
});

test("rejects malformed namespace", () => {
  assert.throws(() =>
    parseCatalog(
      catalog([
        {
          ...channel("feat/x3-test"),
          namespace: "club.migos.x3",
        },
      ]),
    ),
  );
});

test("rejects invalid schema", () => {
  assert.throws(() => parseCatalog('{"schema":2}'));
});

test("rejects oversized payload", () => {
  assert.throws(() => parseCatalog(" ".repeat(1048577)));
});

test("accepts canonical identities across X3 branches", () => {
  const branches = [
    "main",
    "x3",
    "feat/x3-test",
    "fix/x3-relay",
    "experiment/X3-search",
    "feat/x3-dual-channel",
    "dev/x3",
    "feat/x3-" + "a".repeat(100),
  ];

  const channels = branches.map((branch) => channel(branch));

  const parsed = parseCatalog(catalog(channels));

  assert.equal(parsed.channels.length, branches.length);

  for (const branch of branches) {
    const expected = channelIdentity(branch);

    const actual = parsed.channels.find((item) => item.branch === branch);

    assert.ok(actual, branch);
    assert.equal(actual.id, expected.id);
    assert.equal(actual.name, expected.name);
    assert.equal(actual.namespace, expected.namespace);
    assert.equal(actual.downloadUrl, expected.downloadUrl);
    assert.equal(actual.updateUrl, expected.updateUrl);
  }
});

test("rejects distribution belonging to another channel", () => {
  assert.throws(() =>
    parseCatalog(
      catalog([
        {
          ...channel("feat/x3-test"),
          downloadUrl: channel("feat/x3-other").downloadUrl,
        },
      ]),
    ),
  );
});

test("rejects control characters in branch names", () => {
  for (const code of [0, 1, 9, 10, 13, 31, 127]) {
    const branch = "feat/x3-test" + String.fromCharCode(code);

    assert.throws(
      () => parseCatalog(catalog([channel(branch)])),
      /Invalid channel fields/,
    );
  }
});
