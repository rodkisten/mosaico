import { createHash } from "node:crypto";
import { channelIdentity } from "./identity.mjs";
import { compareVersions, parseVersion } from "./version.mjs";

export function sha256(content) {
  return createHash("sha256").update(content).digest("hex");
}

function field(metadata, name) {
  const pattern = new RegExp(`^//[ \\t]*@${name}[ \\t]+([^\\r\\n]+)$`, "gm");

  const matches = [...metadata.matchAll(pattern)];

  if (matches.length !== 1) {
    throw new Error(`Invalid metadata field: ${name}`);
  }

  return matches[0][1].trim();
}

export function validateArtifacts(identity, version, bundle, metadata) {
  parseVersion(version);

  if (
    typeof bundle !== "string" ||
    typeof metadata !== "string" ||
    metadata.length > 65536
  ) {
    throw new Error("Invalid release artifacts");
  }

  if (
    !metadata.startsWith("// ==UserScript==") ||
    !metadata.trimEnd().endsWith("// ==/UserScript==") ||
    !bundle.startsWith(metadata) ||
    bundle.length <= metadata.length
  ) {
    throw new Error("Bundle metadata mismatch");
  }

  const expected = {
    name: identity.name,
    namespace: identity.namespace,
    version,
    updateURL: identity.updateUrl,
    downloadURL: identity.downloadUrl,
  };

  for (const [name, value] of Object.entries(expected)) {
    if (field(metadata, name) !== value) {
      throw new Error(`Artifact identity mismatch: ${name}`);
    }
  }

  return {
    sha256: sha256(bundle),
    metadataSha256: sha256(metadata),
    bytes: Buffer.byteLength(bundle),
  };
}

export function publishRelease(registry, request) {
  if (registry.schema !== 1) {
    throw new Error("Unsupported registry schema");
  }

  const reservation = Object.hasOwn(registry.reservations ?? {}, request.id)
    ? registry.reservations[request.id]
    : undefined;

  if (!reservation) {
    throw new Error("Release reservation missing");
  }

  if (
    reservation.branch !== request.branch ||
    reservation.commit !== request.commit ||
    reservation.version !== request.version
  ) {
    throw new Error("Release reservation mismatch");
  }

  if (compareVersions(request.version, registry.version) > 0) {
    throw new Error("Unallocated release version");
  }

  const identity = channelIdentity(request.branch);

  const integrity = validateArtifacts(
    identity,
    request.version,
    request.bundle,
    request.metadata,
  );

  const channels = registry.channels ?? {};

  const current = Object.hasOwn(channels, identity.id)
    ? channels[identity.id]
    : undefined;

  if (current) {
    const comparison = compareVersions(request.version, current.version);

    if (comparison < 0) {
      return {
        registry,
        channel: current,
        status: "superseded",
      };
    }

    if (comparison === 0) {
      if (
        current.commit !== request.commit ||
        current.sha256 !== integrity.sha256 ||
        current.metadataSha256 !== integrity.metadataSha256
      ) {
        throw new Error("Immutable release conflict");
      }

      return {
        registry,
        channel: current,
        status: "reused",
      };
    }
  }

  const channel = {
    id: identity.id,
    branch: identity.branch,
    name: identity.name,
    namespace: identity.namespace,
    stable: identity.stable,
    version: request.version,
    commit: request.commit,
    downloadUrl: identity.downloadUrl,
    updateUrl: identity.updateUrl,
    publishedAt: request.publishedAt,
    ...integrity,
  };

  return {
    registry: {
      ...registry,
      channels: {
        ...channels,
        [identity.id]: channel,
      },
    },
    channel,
    status: "published",
  };
}

export function channelCatalog(registry) {
  return {
    schema: 1,
    globalVersion: registry.version,
    channels: Object.values(registry.channels ?? {}).sort((a, b) => {
      if (a.stable !== b.stable) {
        return a.stable ? -1 : 1;
      }

      return a.branch.localeCompare(b.branch);
    }),
  };
}
