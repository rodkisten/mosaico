import assert from "node:assert/strict";
import { test } from "node:test";
import { complete, completeRequest } from "../extension/completion.mjs";

const channels = () => [
  { branch: "main" },
  { branch: "feat/x3-dual-channel" },
  { branch: "feat/x3-smart-lists" },
];

const values = (result) => result.items.map((item) => item.value);

test("completes root commands", () => {
  assert.deepEqual(values(complete([], "ins")), ["install"]);
});

test("completes nested channel commands", () => {
  assert.deepEqual(values(complete(["channels"])), ["local", "verify"]);
});

test("completes branches dynamically", () => {
  assert.deepEqual(values(complete(["install"], "feat/", channels)), [
    "feat/x3-dual-channel",
    "feat/x3-smart-lists",
  ]);
});

test("deduplicates Stable", () => {
  assert.deepEqual(values(complete(["play"], "main", channels)), ["main"]);
});

test("supports fully qualified commands", () => {
  assert.deepEqual(
    values(complete(["orb", "x3", "update"], "feat/x3-s", channels)),
    ["feat/x3-smart-lists"],
  );
});

test("completes global flags", () => {
  assert.deepEqual(values(complete(["install"], "--j")), ["--json"]);
});

test("does not complete extra arguments", () => {
  assert.deepEqual(complete(["install", "main"], "", channels), { items: [] });
});

test("supports offline Stable completion", () => {
  assert.deepEqual(
    values(
      complete(["install"], "", () => {
        throw new Error("Git unavailable");
      }),
    ),
    ["main"],
  );
});

test("rejects malformed completion words", () => {
  assert.deepEqual(complete([null], ""), { items: [] });
});

test("accepts completion request objects", () => {
  assert.deepEqual(
    values(
      completeRequest({
        words: ["channels"],
        prefix: "v",
      }),
    ),
    ["verify"],
  );
});
