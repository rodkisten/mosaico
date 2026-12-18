import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { channelIdentity } from "../../release/identity.mjs";
import { install } from "../lifecycle.mjs";

export function installationArguments(branch, url) {
  const identity = channelIdentity(branch);

  if (url !== identity.downloadUrl) {
    throw new Error("Unexpected installation URL");
  }

  return ["open", url];
}

export async function openInstallation(branch = "main", dependencies = {}) {
  const prepare = dependencies.install ?? install;
  const spawn = dependencies.spawn ?? spawnSync;
  const prepared = await prepare(branch);

  if (prepared.status !== "awaiting-confirmation") {
    throw new Error("Installation was not prepared");
  }

  const args = installationArguments(branch, prepared.url);

  const executable = join(homedir(), ".local", "bin", "prisma-desktop");

  const result = spawn(executable, args, {
    stdio: ["ignore", 2, 2],
    timeout: 30000,
  });

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(`Prisma Desktop failed: ${result.status ?? result.signal}`);
  }

  return {
    ...prepared,
    navigationRequested: true,
    installed: null,
    transport: "prisma-desktop",
    instruction: "Confirm installation in ScriptCat",
  };
}
