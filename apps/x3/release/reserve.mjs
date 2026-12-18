import { execFileSync, spawnSync } from "node:child_process";

import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";

import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { channelIdentity, registryBranch } from "./identity.mjs";

import { reserveVersion } from "./version.mjs";

const branch = process.env.X3_RELEASE_BRANCH;
const commit = process.env.X3_RELEASE_COMMIT;
const id = process.env.X3_RELEASE_ID;
const floor = process.env.X3_RELEASE_FLOOR;

const channel = channelIdentity(branch);

if (!/^[a-f0-9]{40}$/.test(commit ?? "")) {
  throw new Error("Invalid release commit");
}

if (!/^[a-zA-Z0-9._-]{1,128}$/.test(id ?? "")) {
  throw new Error("Invalid release ID");
}

const remote = execFileSync("git", ["remote", "get-url", "origin"], {
  encoding: "utf8",
}).trim();

const allowedRemotes = [
  "https://github.com/rodkisten/mosaico.git",
  "https://github.com/rodkisten/mosaico",
  "git@github.com:rodkisten/mosaico.git",
];

if (!allowedRemotes.includes(remote)) {
  throw new Error("Unexpected release repository");
}

const directory = mkdtempSync(join(tmpdir(), "x3-release-"));

const ref = `refs/heads/${registryBranch}`;

function git(args) {
  return execFileSync("git", args, {
    cwd: directory,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function push() {
  return spawnSync("git", ["push", "origin", `HEAD:${ref}`], {
    cwd: directory,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

try {
  git(["init", "-q"]);
  git(["remote", "add", "origin", remote]);

  git(["config", "user.name", "X3 Release Engine"]);

  git([
    "config",
    "user.email",
    "41898282+github-actions[bot]@users.noreply.github.com",
  ]);

  for (let attempt = 1; attempt <= 12; attempt++) {
    const existing = git(["ls-remote", "--heads", "origin", ref]);

    const path = join(directory, "registry.json");

    let registry;

    if (existing) {
      git(["fetch", "--no-tags", "origin", ref]);
      git(["checkout", "--detach", "-f", "FETCH_HEAD"]);

      registry = JSON.parse(readFileSync(path, "utf8"));
    } else {
      throw new Error("Registry not initialized; refusing to reset counter");
    }

    const result = reserveVersion(registry, {
      id,
      branch: channel.branch,
      commit,
      floor,
    });

    if (result.reused) {
      console.log(result.reservation.version);
      break;
    }

    writeFileSync(path, JSON.stringify(result.registry, null, 2) + "\n");

    git(["add", "registry.json"]);

    git([
      "commit",
      "-qm",
      `release(x3): reserve ${result.reservation.version} [skip ci]`,
    ]);

    const outcome = push();

    if (outcome.status === 0) {
      console.log(result.reservation.version);
      break;
    }

    if (attempt === 12) {
      throw new Error("Global release reservation failed after 12 attempts");
    }

    console.error(`Reservation conflict or push failure; retry ${attempt}/12`);

    await sleep(250 * attempt + Math.random() * 250);
  }
} finally {
  rmSync(directory, {
    recursive: true,
    force: true,
  });
}
