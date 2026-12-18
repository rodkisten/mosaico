import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import {
  readCompletion,
  resolveCompletionRequest,
} from "../extension/completion-protocol.mjs";

test("resolves native root completion", () => {
  assert.deepEqual(
    resolveCompletionRequest({
      words: [],
      cursor: 0,
      prefix: "ins",
    }),
    { items: [{ value: "install" }] },
  );
});

test("resolves nested completion", () => {
  assert.deepEqual(
    resolveCompletionRequest({
      words: ["channels"],
      cursor: 1,
      prefix: "v",
    }),
    { items: [{ value: "verify" }] },
  );
});

test("respects completion cursor", () => {
  assert.deepEqual(
    resolveCompletionRequest({
      words: ["channels", "v"],
      cursor: 1,
      prefix: "v",
    }),
    { items: [{ value: "verify" }] },
  );
});

test("rejects null requests", () => {
  assert.deepEqual(resolveCompletionRequest(null), { items: [] });
});

test("rejects malformed input", async () => {
  assert.deepEqual(await readCompletion(Readable.from(["invalid JSON"])), {
    items: [],
  });
});

test("rejects oversized input", async () => {
  assert.deepEqual(await readCompletion(Readable.from(["x".repeat(65537)])), {
    items: [],
  });
});

test("reads chunked completion input", async () => {
  assert.deepEqual(
    await readCompletion(
      Readable.from(['{"words":["channels"],', '"cursor":1,"prefix":"v"}']),
    ),
    { items: [{ value: "verify" }] },
  );
});

test("entrypoint supports native Orb protocol", () => {
  const entrypoint = new URL("../extension/index.mjs", import.meta.url);

  const result = spawnSync(
    process.execPath,
    [entrypoint.pathname, "__orb", "complete"],
    {
      input: JSON.stringify({
        words: [],
        cursor: 0,
        prefix: "ins",
      }),
      encoding: "utf8",
      timeout: 5000,
    },
  );

  assert.equal(result.status, 0);
  assert.equal(result.stderr, "");

  assert.deepEqual(JSON.parse(result.stdout), {
    items: [{ value: "install" }],
  });
});
