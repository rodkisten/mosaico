import test from "node:test";
import assert from "node:assert/strict";
import { ownerCandidate, classifyOwner } from "../src/list-identity.ts";

test("extracts a single owner candidate", () => {
  assert.equal(ownerCandidate("My list @owner"), "owner");
});

test("deduplicates repeated handles", () => {
  assert.equal(ownerCandidate("@Owner @owner"), "owner");
});

test("rejects ambiguous ownership", () => {
  assert.equal(ownerCandidate("@owner @another"), undefined);
});

test("rejects missing ownership", () => {
  assert.equal(ownerCandidate("List without owner"), undefined);
});

test("rejects overlong handles", () => {
  assert.equal(ownerCandidate("@abcdefghijklmnop"), undefined);
});

test("matches owner case insensitively", () => {
  assert.equal(classifyOwner("Owner", "owner"), "owned");
});

test("identifies external ownership", () => {
  assert.equal(classifyOwner("another", "owner"), "external");
});

test("preserves unknown ownership without viewer", () => {
  assert.equal(classifyOwner("owner", undefined), "unknown");
});

test("preserves unknown ownership without owner", () => {
  assert.equal(classifyOwner(undefined, "viewer"), "unknown");
});
