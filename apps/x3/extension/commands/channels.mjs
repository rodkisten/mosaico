import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { channelIdentity } from "../../release/identity.mjs";
import { loadCatalog, verifyChannel } from "../catalog.mjs";

const repository = fileURLToPath(new URL("../../../../", import.meta.url));

export function localChannels() {
  const refs = execFileSync(
    "git",
    [
      "for-each-ref",
      "--format=%(refname)",
      "refs/heads",
      "refs/remotes/origin",
    ],
    {
      cwd: repository,
      encoding: "utf8",
    },
  );

  const branches = new Set();

  for (const ref of refs.trim().split("\n")) {
    const branch = ref
      .replace(/^refs\/heads\//, "")
      .replace(/^refs\/remotes\/origin\//, "");

    try {
      channelIdentity(branch);
      branches.add(branch);
    } catch {}
  }

  return [...branches].sort().map(channelIdentity);
}

export function channelUrl(branch) {
  return channelIdentity(branch).downloadUrl;
}

export function navigationUrl(branch) {
  channelIdentity(branch);

  const url = new URL("https://x.com/home");

  url.searchParams.set("x3-channel", branch);

  return url.href;
}

export async function verifyChannels() {
  const catalog = await loadCatalog();
  const channels = [];

  for (const channel of catalog.channels) {
    channels.push(await verifyChannel(channel));
  }

  return {
    status: channels.length ? "verified" : "unpublished",
    globalVersion: catalog.globalVersion,
    channels,
  };
}
