import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(
  new URL("../src/relay-channel-cache.ts", import.meta.url),
  "utf8",
);

const compiled = ts.transpileModule(source, {
  compilerOptions: {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
  },
}).outputText;

const {
  relayChannelScope,
  normalizeRelayChannels,
  encodeRelayChannelCache,
  decodeRelayChannelCache,
} = await import(
  "data:text/javascript;base64," + Buffer.from(compiled).toString("base64")
);

test("normalizes and deduplicates relay channels", () => {
  assert.deepEqual(
    normalizeRelayChannels({
      channels: [
        "one",
        { id: "one", title: "One" },
        { chat_id: -100, name: "Two" },
        null,
      ],
    }),
    [
      { id: "one", name: "One" },
      { id: "-100", name: "Two" },
    ],
  );
});

test("supports data envelopes", () => {
  assert.deepEqual(
    normalizeRelayChannels({
      data: [{ key: "a", label: "A" }],
    }),
    [{ id: "a", name: "A" }],
  );
});

test("rejects invalid responses instead of erasing cache", () => {
  assert.throws(() => normalizeRelayChannels({ error: "offline" }));
  assert.throws(() => normalizeRelayChannels([null, {}]));
});

test("confirmed empty catalog is valid", () => {
  assert.deepEqual(normalizeRelayChannels([]), []);
  assert.deepEqual(
    decodeRelayChannelCache(encodeRelayChannelCache("scope", []), "scope"),
    [],
  );
});

test("cache round trip", () => {
  const rows = [{ id: "one", name: "One" }];
  const raw = encodeRelayChannelCache("scope", rows);

  assert.deepEqual(decodeRelayChannelCache(raw, "scope"), rows);
});

test("rejects invalid or mismatched snapshots", () => {
  assert.equal(decodeRelayChannelCache("invalid", "scope"), undefined);

  assert.equal(
    decodeRelayChannelCache(encodeRelayChannelCache("other", []), "scope"),
    undefined,
  );
});

test("isolates account, endpoint and credentials", async () => {
  const first = await relayChannelScope(
    "123",
    "https://relay.example",
    "test-token",
  );

  assert.equal(first.length, 64);
  assert.ok(!first.includes("test-token"));

  for (const args of [
    ["456", "https://relay.example", "test-token"],
    ["123", "https://other.example", "test-token"],
    ["123", "https://relay.example", "another-token"],
  ]) {
    assert.notEqual(first, await relayChannelScope(...args));
  }
});

test("rejects missing account", async () => {
  await assert.rejects(relayChannelScope("", "https://relay.example", ""));
});
