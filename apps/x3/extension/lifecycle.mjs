import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { channelIdentity } from "../release/identity.mjs";
import { loadCatalog, verifyChannel } from "./catalog.mjs";

const repository = fileURLToPath(new URL("../../../", import.meta.url));

function execute(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: repository,
    stdio: ["inherit", 2, 2],
    ...options,
  });

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(`${command} failed: ${result.status ?? result.signal}`);
  }
}

function capture(command, args) {
  const result = spawnSync(command, args, {
    cwd: repository,
    encoding: "utf8",
  });

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(result.stderr.trim());
  }

  return result.stdout.trim();
}

export async function publishedChannel(branch, read = loadCatalog) {
  const identity = channelIdentity(branch);
  const catalog = await read();

  const channel = catalog.channels.find((item) => item.id === identity.id);

  if (!channel) {
    throw new Error(`Unpublished channel: ${branch}`);
  }

  return channel;
}

export async function install(branch = "main", dependencies = {}) {
  const channel = await publishedChannel(branch, dependencies.loadCatalog);

  const verify = dependencies.verifyChannel ?? verifyChannel;

  const integrity = await verify(channel);

  return {
    status: "awaiting-confirmation",
    branch,
    version: channel.version,
    url: channel.downloadUrl,
    integrity,
  };
}

export async function update(branch = "main", dependencies = {}) {
  const channel = await publishedChannel(branch, dependencies.loadCatalog);

  return {
    status: "published",
    branch,
    version: channel.version,
    installedVersion: null,
    url: channel.downloadUrl,
  };
}

export function runtime(action) {
  if (!["reload", "verify"].includes(action)) {
    throw new Error(`Invalid runtime action: ${action}`);
  }

  execute("x3-runtime", [action]);

  return {
    status: "completed",
    action,
  };
}

export function status() {
  return {
    branch: capture("git", ["branch", "--show-current"]),
    commit: capture("git", ["rev-parse", "HEAD"]),
    runtime: runtime("verify"),
  };
}

export function play(branch = "main") {
  channelIdentity(branch);

  const commit = capture("git", [
    "rev-parse",
    "--verify",
    `refs/remotes/origin/${branch}^{commit}`,
  ]);

  const temporary = mkdtempSync(join(tmpdir(), "x3-preview-"));

  const workspace = join(temporary, "workspace");

  let created = false;

  try {
    execute("git", ["worktree", "add", "--detach", workspace, commit]);

    created = true;

    const env = {
      ...process.env,
      X3_RELEASE_BRANCH: branch,
      X3_LOCAL_PREVIEW: "1",
    };

    delete env.X3_RELEASE_VERSION;
    delete env.X3_RELEASE_ID;
    delete env.X3_RELEASE_COMMIT;

    const options = {
      cwd: workspace,
      env,
    };

    execute("pnpm", ["install", "--frozen-lockfile"], options);

    for (const command of ["typecheck", "test", "build"]) {
      execute("pnpm", ["--filter", "@mosaico/x3", command], options);
    }

    execute("node", ["apps/x3/e2e/smoke.mjs"], options);

    return {
      status: "passed",
      branch,
      commit,
      preview: true,
      published: false,
    };
  } finally {
    if (created) {
      execute("git", ["worktree", "remove", "--force", workspace]);
    }

    rmSync(temporary, {
      recursive: true,
      force: true,
    });
  }
}
