import process from "node:process";
import { homedir } from "node:os";
import { join } from "node:path";
import { lstat } from "node:fs/promises";

import { loadPrismaExecutorConfig } from "../src/prisma-executor-config.ts";

import { createPrismaUnixRequest } from "../src/prisma-unix-client.ts";

import { createCaptureFence } from "../src/prisma-capture-fence.ts";

import { createCaptureDiscovery } from "../src/prisma-capture-discovery.ts";

import { createCaptureReconciliation } from "../src/prisma-capture-reconciliation.ts";

import { recoverPersistentCapture } from "../src/prisma-capture-guard.ts";

function log(result) {
  console.log(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      service: "prisma-capture-recovery",
      ...result,
    }),
  );
}

async function main() {
  const mode = process.argv[2];

  if (process.argv.length !== 3 || !["--inspect", "--apply"].includes(mode)) {
    throw new Error("EXPLICIT_MODE_REQUIRED");
  }

  if (process.env.PRISMA_CAPTURE_LOCKED !== "1") {
    throw new Error("LOCK_REQUIRED");
  }

  const config = await loadPrismaExecutorConfig();

  if (config.environment !== "development") {
    throw new Error("ENVIRONMENT_NOT_ENABLED");
  }

  const directory = join(
    homedir(),
    ".local/state/prisma-capture",
    config.environment,
  );

  const socket = await lstat(config.socket);

  if (!socket.isSocket()) {
    throw new Error("PRISMA_UNAVAILABLE");
  }

  const request = createPrismaUnixRequest(config.socket, 5000);

  const fence = createCaptureFence(request, config.environment);

  const discovery = createCaptureDiscovery(config);

  await discovery.check();
  await fence.check();

  const adapter = createCaptureReconciliation({
    ...config,
    request,
  });

  const result = await recoverPersistentCapture(
    {
      directory,
      reconcile: adapter.reconcile,
    },
    mode === "--apply" ? "apply" : "inspect",
  );

  log({
    environment: config.environment,
    mode,
    ...result,
  });

  const successful = new Set([
    "RECOVERY_NOT_REQUIRED",
    "RECOVERY_READY",
    "RECOVERY_APPLIED",
  ]);

  process.exitCode = successful.has(result.code) ? 0 : 78;
}

const safeReasons = new Set([
  "EXPLICIT_MODE_REQUIRED",
  "LOCK_REQUIRED",
  "ENVIRONMENT_NOT_ENABLED",
  "ENVIRONMENT_MISMATCH",
  "PRISMA_UNAVAILABLE",
  "DAEMON_UNAVAILABLE",
  "DAEMON_NOT_READY",
  "INVALID_TOKEN_FILE",
  "UNSAFE_STATE_DIRECTORY",
  "UNSAFE_STATE_FILE",
]);

main().catch((error) => {
  log({
    code: safeReasons.has(error?.message)
      ? error.message
      : "RECOVERY_UNAVAILABLE",
    changed: false,
  });

  process.exitCode = 78;
});
