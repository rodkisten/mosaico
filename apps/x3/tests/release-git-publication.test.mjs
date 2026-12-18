import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { channelIdentity } from "../release/identity.mjs";

import { sha256 } from "../release/publication.mjs";

const reserveScript = fileURLToPath(
  new URL("../release/reserve.mjs", import.meta.url),
);

const publishScript = fileURLToPath(
  new URL("../release/publish.mjs", import.meta.url),
);

const canonical = "https://github.com/rodkisten/mosaico.git";

test("complete atomic publication lifecycle", { timeout: 120000 }, () => {
  const directory = mkdtempSync(join(tmpdir(), "x3-publication-test-"));

  const remote = join(directory, "remote.git");
  const workspace = join(directory, "workspace");
  const artifacts = join(directory, "artifacts");

  mkdirSync(workspace);
  mkdirSync(artifacts);

  const env = { ...process.env };

  for (const key of Object.keys(env)) {
    if (
      key.startsWith("GIT_") ||
      key.startsWith("X3_") ||
      key === "GH_TOKEN" ||
      key === "GITHUB_TOKEN"
    ) {
      delete env[key];
    }
  }

  Object.assign(env, {
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_TERMINAL_PROMPT: "0",
    GIT_CONFIG_COUNT: "2",
    GIT_CONFIG_KEY_0: `url.file://${remote}.insteadOf`,
    GIT_CONFIG_VALUE_0: canonical,
    GIT_CONFIG_KEY_1: "protocol.file.allow",
    GIT_CONFIG_VALUE_1: "always",
    GIT_AUTHOR_NAME: "X3 Integration",
    GIT_AUTHOR_EMAIL: "integration@example.invalid",
    GIT_COMMITTER_NAME: "X3 Integration",
    GIT_COMMITTER_EMAIL: "integration@example.invalid",
  });

  function git(args, cwd = workspace) {
    return execFileSync("git", args, {
      cwd,
      env,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  }

  function head(branch) {
    return git(["--git-dir", remote, "rev-parse", `refs/heads/${branch}`]);
  }

  function show(branch, path) {
    return git(["--git-dir", remote, "show", `refs/heads/${branch}:${path}`]);
  }

  function registry() {
    return JSON.parse(show("x3-releases", "registry.json"));
  }

  function catalog() {
    return JSON.parse(show("x3-releases", "catalog.json"));
  }

  function run(script, extra) {
    return spawnSync(process.execPath, [script], {
      cwd: workspace,
      env: { ...env, ...extra },
      encoding: "utf8",
      timeout: 90000,
    });
  }

  function success(result) {
    assert.equal(result.status, 0, result.stderr || String(result.error));

    return result.stdout.trim();
  }

  function reserve(branch, commit, id) {
    const request = {
      X3_RELEASE_BRANCH: branch,
      X3_RELEASE_COMMIT: commit,
      X3_RELEASE_ID: id,
      X3_RELEASE_FLOOR: "0.1.93",
      X3_ARTIFACT_DIR: artifacts,
    };

    return {
      ...request,
      X3_RELEASE_VERSION: success(run(reserveScript, request)),
    };
  }

  function build(request) {
    const identity = channelIdentity(request.X3_RELEASE_BRANCH);

    const metadata = [
      "// ==UserScript==",
      `// @name ${identity.name}`,
      `// @namespace ${identity.namespace}`,
      `// @version ${request.X3_RELEASE_VERSION}`,
      `// @updateURL ${identity.updateUrl}`,
      `// @downloadURL ${identity.downloadUrl}`,
      "// ==/UserScript==",
      "",
    ].join("\n");

    const bundle =
      metadata + `console.log(${JSON.stringify(request.X3_RELEASE_COMMIT)});\n`;

    writeFileSync(join(artifacts, identity.file), bundle);

    writeFileSync(join(artifacts, identity.metaFile), metadata);

    return { identity, bundle, metadata };
  }

  function publish(request) {
    return JSON.parse(success(run(publishScript, request)));
  }

  function advance(branch, value) {
    git(["checkout", branch]);

    writeFileSync(join(workspace, "source.txt"), value);

    git(["add", "source.txt"]);
    git(["commit", "-qm", value]);

    git(["push", "origin", `HEAD:refs/heads/${branch}`]);

    return head(branch);
  }

  try {
    git(["init", "--bare", remote], directory);
    git(["init", "-b", "main"]);

    git(["remote", "add", "origin", canonical]);

    mkdirSync(join(workspace, "apps/x3"), {
      recursive: true,
    });

    writeFileSync(
      join(workspace, "apps/x3/x3.meta.js"),
      "// @version 0.1.93\n",
    );

    writeFileSync(
      join(workspace, "apps/x3/x3.user.js"),
      "// @version 0.1.93\nvoid 0;\n",
    );

    writeFileSync(join(workspace, "source.txt"), "initial");

    git(["add", "."]);
    git(["commit", "-qm", "initial source"]);

    git(["push", "origin", "HEAD:refs/heads/main"]);

    const stableSource = head("main");
    const experimental = "feat/x3-integration";

    git(["branch", experimental]);

    git(["push", "origin", `refs/heads/${experimental}`]);

    git(["checkout", "--orphan", "x3-releases"]);
    git(["rm", "-rf", "."]);

    writeFileSync(
      join(workspace, "registry.json"),
      JSON.stringify({
        schema: 1,
        version: "0.1.93",
        reservations: {},
      }),
    );

    git(["add", "registry.json"]);
    git(["commit", "-qm", "initialize registry"]);

    git(["push", "origin", "HEAD:refs/heads/x3-releases"]);

    git(["checkout", "main"]);

    const blocked = reserve(
      experimental,
      head(experimental),
      "blocked-experiment",
    );

    build(blocked);

    const blockedHead = head("x3-releases");
    const rejected = run(publishScript, blocked);

    assert.notEqual(rejected.status, 0);
    assert.match(rejected.stderr, /Publish multichannel Stable/);

    assert.equal(head("x3-releases"), blockedHead);

    console.log("PASS experimental publication blocked before Stable");

    const stable = reserve("main", stableSource, "stable-first");

    const stableArtifacts = build(stable);

    const first = publish(stable);

    assert.equal(first.status, "published");

    assert.equal(first.channel.sha256, sha256(stableArtifacts.bundle));

    assert.equal(
      show("main", "apps/x3/x3.user.js"),
      stableArtifacts.bundle.trim(),
    );

    assert.equal(
      show("x3-releases", "channels/stable/x3.user.js"),
      stableArtifacts.bundle.trim(),
    );

    assert.equal(catalog().channels[0].version, stable.X3_RELEASE_VERSION);

    assert.notEqual(head("main"), stableSource);

    console.log("PASS atomic Stable mirror and registry");

    const publishedHead = head("x3-releases");

    assert.equal(publish(stable).status, "reused");

    assert.equal(head("x3-releases"), publishedHead);

    console.log("PASS publication retry is idempotent");

    const dev = reserve(experimental, head(experimental), "experiment-first");

    const devArtifacts = build(dev);

    assert.equal(publish(dev).status, "published");

    assert.equal(
      show(
        "x3-releases",
        `channels/${devArtifacts.identity.id}/${devArtifacts.identity.file}`,
      ),
      devArtifacts.bundle.trim(),
    );

    assert.equal(catalog().channels.length, 2);

    console.log("PASS independent experimental distribution");

    const old = reserve(experimental, head(experimental), "experiment-old");

    const newerSource = advance(experimental, "new experimental source");

    const newer = reserve(experimental, newerSource, "experiment-new");

    build(newer);

    assert.equal(publish(newer).status, "published");

    build(old);

    assert.equal(publish(old).status, "superseded");

    assert.equal(
      registry().channels[devArtifacts.identity.id].version,
      newer.X3_RELEASE_VERSION,
    );

    console.log("PASS late publication cannot roll back");

    const stale = reserve(experimental, newerSource, "stale-source");

    advance(experimental, "source changed during build");

    build(stale);

    const beforeStale = head("x3-releases");

    const staleResult = run(publishScript, stale);

    assert.notEqual(staleResult.status, 0);

    assert.match(staleResult.stderr, /Source branch changed/);

    assert.equal(head("x3-releases"), beforeStale);

    console.log("PASS stale source rejected");

    git(["push", "origin", "--delete", experimental]);

    assert.ok(
      show(
        "x3-releases",
        `channels/${devArtifacts.identity.id}/${devArtifacts.identity.file}`,
      ),
    );

    console.log("PASS distribution survives source branch deletion");

    const registryBeforeAtomic = head("x3-releases");
    const mainBeforeAtomic = head("main");

    git(["fetch", "origin", "refs/heads/x3-releases"]);

    git(["checkout", "--detach", "FETCH_HEAD"]);

    writeFileSync(join(workspace, "atomic-test.txt"), "must not publish");

    git(["add", "atomic-test.txt"]);
    git(["commit", "-qm", "atomic test"]);

    const candidate = git(["rev-parse", "HEAD"]);

    const atomicFailure = spawnSync(
      "git",
      [
        "push",
        "--atomic",
        "origin",
        `${candidate}:refs/heads/x3-releases`,
        `${stableSource}:refs/heads/main`,
      ],
      {
        cwd: workspace,
        env,
        encoding: "utf8",
      },
    );

    assert.notEqual(atomicFailure.status, 0);

    assert.equal(head("x3-releases"), registryBeforeAtomic);

    assert.equal(head("main"), mainBeforeAtomic);

    console.log("PASS rejected atomic push changes neither ref");

    console.log(
      JSON.stringify({
        status: "passed",
        channels: catalog().channels.length,
        globalVersion: registry().version,
        reservations: Object.keys(registry().reservations).length,
        remote: "temporary local Git repository",
      }),
    );
  } finally {
    rmSync(directory, {
      recursive: true,
      force: true,
    });
  }
});
