import { channelIdentity } from "./identity.mjs";

export function resolveBuildIdentity(env = process.env) {
  if (env.X3_RELEASE_BRANCH !== undefined) {
    return channelIdentity(env.X3_RELEASE_BRANCH);
  }

  if (env.X3_RELEASE_VERSION || env.X3_RELEASE_ID) {
    throw new Error("Release requires explicit X3_RELEASE_BRANCH");
  }

  const branch = env.GITHUB_HEAD_REF || env.GITHUB_REF_NAME || "main";

  try {
    return channelIdentity(branch);
  } catch {
    return channelIdentity("main");
  }
}
