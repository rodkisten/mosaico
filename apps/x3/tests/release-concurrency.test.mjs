import assert from "node:assert/strict";
import test from "node:test";

import { execFileSync, spawn } from "node:child_process";

import { mkdtempSync, writeFileSync, rmSync } from "node:fs";

import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const allocator = fileURLToPath(
  new URL("../release/reserve.mjs", import.meta.url),
);

test(
  "concurrent Git reservations are globally unique",
  { timeout: 120000 },
  async () => {
    const temp = mkdtempSync(join(tmpdir(), "x3-concurrency-"));

    const remote = join(temp, "remote.git");
    const client = join(temp, "client");

    const origin = "https://github.com/rodkisten/mosaico.git";

    function git(args, cwd = temp) {
      return execFileSync("git", args, {
        cwd,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      }).trim();
    }

    try {
      git(["init", "--bare", remote]);
      git(["init", client]);

      git(["config", "user.name", "X3 Test"], client);

      git(["config", "user.email", "test@example.com"], client);

      writeFileSync(
        join(client, "registry.json"),
        JSON.stringify({
          schema: 1,
          version: "0.1.93",
          reservations: {},
        }),
      );

      git(["add", "registry.json"], client);
      git(["commit", "-qm", "Initialize"], client);

      git(["push", remote, "HEAD:refs/heads/x3-releases"], client);

      git(["remote", "add", "origin", origin], client);

      const env = {
        ...process.env,
        GIT_CONFIG_COUNT: "2",
        GIT_CONFIG_KEY_0: `url.file://${remote}.insteadOf`,
        GIT_CONFIG_VALUE_0: origin,
        GIT_CONFIG_KEY_1: "protocol.file.allow",
        GIT_CONFIG_VALUE_1: "always",
      };

      function reserve(index) {
        return new Promise((resolve, reject) => {
          const child = spawn(process.execPath, [allocator], {
            cwd: client,
            env: {
              ...env,
              X3_RELEASE_BRANCH: `feat/x3-test-${index % 4}`,
              X3_RELEASE_COMMIT: "a".repeat(40),
              X3_RELEASE_ID: `test-${index}`,
              X3_RELEASE_FLOOR: "0.1.93",
            },
            stdio: ["ignore", "pipe", "pipe"],
          });

          let stdout = "";
          let stderr = "";

          child.stdout.on("data", (chunk) => {
            stdout += chunk;
          });

          child.stderr.on("data", (chunk) => {
            stderr += chunk;
          });

          child.on("error", reject);

          child.on("close", (code) => {
            if (code === 0) {
              resolve(stdout.trim());
            } else {
              reject(new Error(stderr));
            }
          });
        });
      }

      const versions = await Promise.all(
        Array.from({ length: 16 }, (_, index) => reserve(index)),
      );

      assert.equal(new Set(versions).size, 16);

      const patches = versions
        .map((version) => Number(version.split(".")[2]))
        .sort((a, b) => a - b);

      assert.deepEqual(
        patches,
        Array.from({ length: 16 }, (_, index) => 94 + index),
      );

      const repeated = await Promise.all([reserve(0), reserve(0), reserve(0)]);

      assert.deepEqual(repeated, Array(3).fill(versions[0]));

      const registry = JSON.parse(
        git([
          `--git-dir=${remote}`,
          "show",
          "refs/heads/x3-releases:registry.json",
        ]),
      );

      assert.equal(registry.version, "0.1.109");

      assert.equal(Object.keys(registry.reservations).length, 16);

      console.log(
        JSON.stringify({
          workers: 16,
          unique: new Set(versions).size,
          first: "0.1.94",
          last: registry.version,
          idempotent: true,
        }),
      );
    } finally {
      rmSync(temp, {
        recursive: true,
        force: true,
      });
    }
  },
);
