import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";

import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { channelIdentity, registryBranch } from "./identity.mjs";

import { channelCatalog, publishRelease } from "./publication.mjs";

import { gitTransport, validateRemote } from "./git-transport.mjs";

import { compareVersions } from "./version.mjs";

const branch = process.env.X3_RELEASE_BRANCH;
const commit = process.env.X3_RELEASE_COMMIT;
const id = process.env.X3_RELEASE_ID;
const version = process.env.X3_RELEASE_VERSION;

const identity = channelIdentity(branch);

if (!/^[a-f0-9]{40}$/.test(commit ?? "")) {
  throw new Error("Invalid release commit");
}

if (!/^[a-zA-Z0-9._-]{1,128}$/.test(id ?? "")) {
  throw new Error("Invalid release ID");
}

const source = gitTransport(process.cwd());

const remote = validateRemote(
  source.run(["config", "--local", "--get", "remote.origin.url"]),
);

const artifacts = resolve(process.env.X3_ARTIFACT_DIR ?? "apps/x3");

const bundle = readFileSync(join(artifacts, identity.file), "utf8");

const metadata = readFileSync(join(artifacts, identity.metaFile), "utf8");

const directory = mkdtempSync(join(tmpdir(), "x3-publish-"));

const git = gitTransport(directory);

const registryRef = `refs/heads/${registryBranch}`;
const sourceRef = `refs/heads/${branch}`;

const request = {
  branch,
  commit,
  id,
  version,
  bundle,
  metadata,
  publishedAt: new Date().toISOString(),
};

function writeJson(path, value) {
  writeFileSync(path, JSON.stringify(value, null, 2) + "\n");
}

function remoteHead(ref) {
  return git.run(["ls-remote", "--heads", "origin", ref]).split(/\s+/)[0];
}

function writeArtifacts(path) {
  mkdirSync(path, { recursive: true });

  writeFileSync(join(path, identity.file), bundle);

  writeFileSync(join(path, identity.metaFile), metadata);
}

function configure() {
  git.run(["init", "-q"]);

  git.run(["remote", "add", "origin", remote]);

  git.run(["config", "user.name", "X3 Release Engine"]);

  git.run([
    "config",
    "user.email",
    "41898282+github-actions[bot]@users.noreply.github.com",
  ]);
}

function checkout(ref) {
  git.run(["fetch", "--no-tags", "origin", ref]);

  git.run(["checkout", "--detach", "-f", "FETCH_HEAD"]);

  return git.run(["rev-parse", "HEAD"]);
}

function registryCommit(registry) {
  const path = join(directory, "channels", identity.id);

  writeArtifacts(path);

  writeJson(join(directory, "registry.json"), registry);

  writeJson(join(directory, "catalog.json"), channelCatalog(registry));

  git.run(["add", "registry.json", "catalog.json", `channels/${identity.id}`]);

  git.run([
    "commit",
    "-qm",
    `release(x3): ${identity.id} ${version} [skip ci]`,
  ]);

  return git.run(["rev-parse", "HEAD"]);
}

function stableCommit() {
  const head = checkout(sourceRef);

  if (head !== commit) {
    throw new Error("Stable source changed");
  }

  const path = join(directory, "apps/x3");

  const previous = readFileSync(join(path, identity.metaFile), "utf8").match(
    /^\/\/\s*@version\s+(\d+\.\d+\.\d+)$/m,
  )?.[1];

  if (previous && compareVersions(version, previous) <= 0) {
    throw new Error("Stable version rollback");
  }

  writeArtifacts(path);

  git.run(["add", `apps/x3/${identity.file}`, `apps/x3/${identity.metaFile}`]);

  git.run(["commit", "-qm", `chore(x3): publish ${version} [skip ci]`]);

  return git.run(["rev-parse", "HEAD"]);
}

async function publish() {
  for (let attempt = 1; attempt <= 32; attempt++) {
    checkout(registryRef);

    const registry = JSON.parse(
      readFileSync(join(directory, "registry.json"), "utf8"),
    );

    const result = publishRelease(registry, request);

    if (result.status !== "published") {
      console.log(
        JSON.stringify({
          status: result.status,
          channel: result.channel,
        }),
      );

      return;
    }

    if (remoteHead(sourceRef) !== commit) {
      throw new Error("Source branch changed or was deleted");
    }

    if (!identity.stable && !registry.channels?.stable) {
      throw new Error("Publish multichannel Stable before experiments");
    }

    const registryHead = registryCommit(result.registry);

    const refs = [`${registryHead}:${registryRef}`];

    if (identity.stable) {
      refs.push(`${stableCommit()}:${sourceRef}`);
    }

    if (remoteHead(sourceRef) !== commit) {
      throw new Error("Source changed before publication");
    }

    const outcome = git.attempt(["push", "--atomic", "origin", ...refs]);

    if (outcome.status === 0) {
      console.log(
        JSON.stringify({
          status: "published",
          channel: result.channel,
        }),
      );

      return;
    }

    if (attempt === 32) {
      throw new Error("Publication failed after 32 attempts");
    }

    console.error(`Publication conflict; retry ${attempt}/32`);

    await sleep(Math.min(1500, 100 * attempt) + Math.random() * 500);
  }
}

try {
  configure();
  await publish();
} finally {
  rmSync(directory, {
    recursive: true,
    force: true,
  });
}
