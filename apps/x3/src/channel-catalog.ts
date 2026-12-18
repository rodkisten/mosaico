import { isNewerVersion } from "./update-metadata";

const repository = "https://raw.githubusercontent.com/rodkisten/mosaico";

export const catalogUrl = `${repository}/x3-releases/catalog.json`;

export interface CatalogChannel {
  id: string;
  branch: string;
  name: string;
  namespace: string;
  stable: boolean;
  version: string;
  downloadUrl: string;
  updateUrl: string;
  publishedAt: string;
}

export interface ChannelCatalog {
  schema: 1;
  globalVersion: string;
  channels: CatalogChannel[];
}

const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function validVersion(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 128 &&
    versionPattern.test(value)
  );
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasControlCharacters(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);

    if (code <= 31 || code === 127) {
      return true;
    }
  }

  return false;
}

function parseChannel(value: unknown): CatalogChannel {
  if (!record(value)) {
    throw new Error("Invalid channel");
  }

  const {
    id,
    branch,
    name,
    namespace,
    stable,
    version,
    downloadUrl,
    updateUrl,
    publishedAt,
  } = value;

  if (
    typeof id !== "string" ||
    typeof branch !== "string" ||
    typeof name !== "string" ||
    typeof namespace !== "string" ||
    typeof stable !== "boolean" ||
    typeof downloadUrl !== "string" ||
    typeof updateUrl !== "string" ||
    typeof publishedAt !== "string" ||
    !validVersion(version) ||
    branch.length > 1024 ||
    hasControlCharacters(branch) ||
    !Number.isFinite(Date.parse(publishedAt))
  ) {
    throw new Error("Invalid channel fields");
  }

  if (stable) {
    if (
      id !== "stable" ||
      branch !== "main" ||
      namespace !== "club.migos.x3" ||
      name !== "X3" ||
      downloadUrl !== `${repository}/main/apps/x3/x3.user.js` ||
      updateUrl !== `${repository}/main/apps/x3/x3.meta.js`
    ) {
      throw new Error("Invalid Stable identity");
    }
  } else {
    if (
      !/^[a-z0-9-]{1,64}-[a-f0-9]{16}$/.test(id) ||
      branch === "main" ||
      branch === "x3-releases" ||
      !branch.toLowerCase().includes("x3") ||
      namespace !== `club.migos.x3.${id}` ||
      name !== `X3 · ${branch}` ||
      downloadUrl !==
        `${repository}/x3-releases/channels/${id}/x3.channel.user.js` ||
      updateUrl !==
        `${repository}/x3-releases/channels/${id}/x3.channel.meta.js`
    ) {
      throw new Error("Invalid experimental identity");
    }
  }

  return {
    id,
    branch,
    name,
    namespace,
    stable,
    version,
    downloadUrl,
    updateUrl,
    publishedAt,
  };
}

export function parseCatalog(source: string): ChannelCatalog {
  if (source.length > 1048576) {
    throw new Error("Catalog too large");
  }

  const value: unknown = JSON.parse(source);

  if (
    !record(value) ||
    value.schema !== 1 ||
    !validVersion(value.globalVersion) ||
    !Array.isArray(value.channels) ||
    value.channels.length > 1000
  ) {
    throw new Error("Invalid channel catalog");
  }

  const channels = value.channels.map(parseChannel);
  const ids = new Set<string>();
  const branches = new Set<string>();

  for (const channel of channels) {
    if (
      ids.has(channel.id) ||
      branches.has(channel.branch) ||
      isNewerVersion(channel.version, value.globalVersion)
    ) {
      throw new Error("Inconsistent channel catalog");
    }

    ids.add(channel.id);
    branches.add(channel.branch);
  }

  return {
    schema: 1,
    globalVersion: value.globalVersion,
    channels: channels.sort((a, b) => {
      if (a.stable !== b.stable) {
        return a.stable ? -1 : 1;
      }

      return a.branch.localeCompare(b.branch);
    }),
  };
}
