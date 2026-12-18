import assert from "node:assert/strict";
import test from "node:test";

import {
  compareVersions,
  nextVersion,
  parseVersion,
  reserveVersion,
} from "../release/version.mjs";

const initial = () => ({
  schema: 1,
  version: "0.1.93",
  reservations: {},
});

const request = (id, branch) => ({
  id,
  branch,
  commit: "a".repeat(40),
});

test("global versions increase across branches", () => {
  let registry = initial();

  const branches = ["main", "feat/x3-turbo", "fix/x3-relay", "main"];

  const versions = [];

  for (const [index, branch] of branches.entries()) {
    const result = reserveVersion(registry, request(`run-${index}`, branch));

    registry = result.registry;
    versions.push(result.reservation.version);
  }

  assert.deepEqual(versions, ["0.1.94", "0.1.95", "0.1.96", "0.1.97"]);
});

test("workflow retries reuse reservation", () => {
  const input = request("run-1", "feat/x3-turbo");

  const first = reserveVersion(initial(), input);

  const second = reserveVersion(first.registry, input);

  assert.equal(second.reused, true);

  assert.equal(second.reservation.version, first.reservation.version);
});

test("reservation IDs cannot change branch", () => {
  const first = reserveVersion(initial(), request("run-1", "main"));

  assert.throws(() =>
    reserveVersion(first.registry, request("run-1", "feat/x3-turbo")),
  );
});

test("version floor prevents rollback", () => {
  assert.equal(nextVersion("0.1.93", "0.2.10"), "0.2.11");
});

test("numeric comparison handles patch boundaries", () => {
  assert.equal(compareVersions("0.1.100", "0.1.99"), 1);

  assert.equal(nextVersion("0.1.999"), "0.1.1000");
});

test("invalid updater versions are rejected", () => {
  for (const value of ["dev-0.1.93", "0.1", "0.01.93", "0.1.-1"]) {
    assert.throws(() => parseVersion(value));
  }
});

test("reservation does not mutate previous registry", () => {
  const registry = initial();

  reserveVersion(registry, request("run-1", "main"));

  assert.deepEqual(registry, initial());
});
