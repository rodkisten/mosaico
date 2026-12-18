import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { channelIdentity } from "./identity.mjs";
import { compareVersions } from "./version.mjs";
import { validateArtifacts } from "./publication.mjs";

const repository = "https://raw.githubusercontent.com/rodkisten/mosaico";

const catalogUrl = `${repository}/x3-releases/catalog.json`;

async function request(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(15000),
    redirect: "error",
    cache: "no-store",
  });

  if (response.status === 404) {
    return undefined;
  }

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${url}`);
  }

  return response.text();
}

async function catalog() {
  const source = await request(catalogUrl);

  if (!source) {
    return undefined;
  }

  const value = JSON.parse(source);

  assert.equal(value.schema, 1);
  assert.ok(Array.isArray(value.channels));

  return value;
}

function print(value) {
  console.log(JSON.stringify(value, null, 2));
}

function localBranches() {
  const output = execFileSync(
    "git",
    [
      "for-each-ref",
      "--format=%(refname)",
      "refs/heads",
      "refs/remotes/origin",
    ],
    { encoding: "utf8" },
  );

  const branches = new Set();

  for (const ref of output.trim().split("\n")) {
    const branch = ref
      .replace(/^refs\/heads\//, "")
      .replace(/^refs\/remotes\/origin\//, "");

    try {
      channelIdentity(branch);
      branches.add(branch);
    } catch {}
  }

  return [...branches].sort();
}

async function verify() {
  const published = await catalog();

  if (!published) {
    console.log("No official channels published yet");
    return;
  }

  for (const channel of published.channels) {
    const identity = channelIdentity(channel.branch);

    for (const field of [
      "id",
      "name",
      "namespace",
      "downloadUrl",
      "updateUrl",
    ]) {
      assert.equal(
        channel[field],
        identity[field],
        `Invalid ${field}: ${channel.branch}`,
      );
    }

    assert.ok(compareVersions(channel.version, published.globalVersion) <= 0);

    const [bundle, metadata] = await Promise.all([
      request(identity.downloadUrl),
      request(identity.updateUrl),
    ]);

    assert.ok(bundle, "Missing bundle");
    assert.ok(metadata, "Missing metadata");

    const integrity = validateArtifacts(
      identity,
      channel.version,
      bundle,
      metadata,
    );

    assert.equal(integrity.sha256, channel.sha256);
    assert.equal(integrity.metadataSha256, channel.metadataSha256);
    assert.equal(integrity.bytes, channel.bytes);

    print({
      status: "verified",
      branch: channel.branch,
      version: channel.version,
      bytes: integrity.bytes,
      sha256: createHash("sha256").update(bundle).digest("hex"),
    });
  }
}

async function main() {
  const [command = "list", branch = "main"] = process.argv.slice(2);

  switch (command) {
    case "list": {
      const published = await catalog();

      print(
        published ?? {
          status: "awaiting-first-release",
          channels: [],
        },
      );

      break;
    }

    case "local":
      print(localBranches().map(channelIdentity));
      break;

    case "info":
      print(channelIdentity(branch));
      break;

    case "url":
      console.log(channelIdentity(branch).downloadUrl);
      break;

    case "open": {
      channelIdentity(branch);

      const url = new URL("https://x.com/home");

      url.searchParams.set("x3-channel", branch);

      console.log(url.href);

      break;
    }

    case "verify":
      await verify();
      break;

    default:
      throw new Error(`Unknown channel command: ${command}`);
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
