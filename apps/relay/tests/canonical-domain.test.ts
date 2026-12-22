import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const root = new URL("../../../", import.meta.url);

const read = (path: string) => readFileSync(new URL(path, root), "utf8");

const domains = [
  "relay.migos.club",
  "telegram.migos.club",
  "xtelegram-cf.migos.club",
];

test("Wrangler preserves all Relay custom domains", () => {
  const config = read("apps/relay/wrangler.toml");

  for (const domain of domains) {
    const escaped = domain.replaceAll(".", "\\.");

    assert.match(config, new RegExp(`pattern\\s*=\\s*"${escaped}"`));
  }
});

test("Relay consumers use the canonical endpoint", () => {
  const paths = [
    "apps/api/src/relay.ts",
    "apps/relay/scriptable/Relay-X-Queue.js",
    "apps/relay/src/services/x-publish-media.ts",
    "apps/x3/src/relay-media.tsx",
    "src/config/defaults.ts",
    "src/userscripts/rodx-studio/sync/cloud.js",
  ];

  for (const path of paths) {
    assert.ok(read(path).includes("https://relay.migos.club"), path);
  }
});

test("manifest permits canonical and legacy domains", () => {
  const manifest = read("src/userscripts/rodx-studio/manifest.js");

  for (const domain of domains) {
    assert.ok(
      manifest.includes(`"${domain}"`) || manifest.includes(`'${domain}'`),
      domain,
    );
  }
});
