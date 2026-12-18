import { createHash } from "node:crypto";

export const registryBranch = "x3-releases";

export function channelIdentity(branch) {
  if (typeof branch !== "string" || !branch) {
    throw new Error("Branch required");
  }

  if (branch === registryBranch) {
    throw new Error("Reserved registry branch");
  }

  const stable = branch === "main";

  if (!stable && !branch.toLowerCase().includes("x3")) {
    throw new Error(`Not an X3 channel: ${branch}`);
  }

  const hash = createHash("sha256").update(branch).digest("hex").slice(0, 16);

  const slug = branch
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);

  const id = stable ? "stable" : `${slug}-${hash}`;

  const namespace = stable ? "club.migos.x3" : `club.migos.x3.${id}`;

  const name = stable ? "X3" : `X3 · ${branch}`;

  const file = stable ? "x3.user.js" : "x3.channel.user.js";

  const metaFile = file.replace(/\.user\.js$/, ".meta.js");

  const base = stable
    ? "https://raw.githubusercontent.com/rodkisten/mosaico/main/apps/x3"
    : `https://raw.githubusercontent.com/rodkisten/mosaico/x3-releases/channels/${id}`;

  return {
    id,
    branch,
    stable,
    name,
    namespace,
    file,
    metaFile,
    downloadUrl: `${base}/${file}`,
    updateUrl: `${base}/${metaFile}`,
  };
}
