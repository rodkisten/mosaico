import assert from "node:assert/strict";
import { channelIdentity } from "../release/identity.mjs";
import { validateArtifacts } from "../release/publication.mjs";
import { compareVersions, parseVersion } from "../release/version.mjs";

const catalogUrl =
  "https://raw.githubusercontent.com/rodkisten/mosaico/x3-releases/catalog.json";

export async function request(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(15000),
    redirect: "error",
    cache: "no-store",
  });

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${url}`);
  }

  return response.text();
}

export function validateCatalog(value) {
  assert.equal(value.schema, 1);
  parseVersion(value.globalVersion);
  assert.ok(Array.isArray(value.channels));
  assert.ok(value.channels.length <= 1000);

  const ids = new Set();

  for (const channel of value.channels) {
    const identity = channelIdentity(channel.branch);

    for (const key of [
      "id",
      "branch",
      "stable",
      "name",
      "namespace",
      "downloadUrl",
      "updateUrl",
    ]) {
      assert.equal(
        channel[key],
        identity[key],
        `Invalid channel ${key}: ${channel.branch}`,
      );
    }

    parseVersion(channel.version);

    assert.ok(compareVersions(channel.version, value.globalVersion) <= 0);

    assert.ok(!ids.has(channel.id));
    ids.add(channel.id);
  }

  return value;
}

export async function loadCatalog(read = request) {
  const source = await read(catalogUrl);

  if (source === null) {
    return {
      schema: 1,
      status: "awaiting-first-release",
      globalVersion: null,
      channels: [],
    };
  }

  assert.ok(source.length <= 1048576);

  return validateCatalog(JSON.parse(source));
}

export async function verifyChannel(channel, read = request) {
  const identity = channelIdentity(channel.branch);

  const [bundle, metadata] = await Promise.all([
    read(identity.downloadUrl),
    read(identity.updateUrl),
  ]);

  assert.ok(bundle, "Missing userscript");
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

  return {
    branch: channel.branch,
    version: channel.version,
    status: "verified",
    ...integrity,
  };
}
