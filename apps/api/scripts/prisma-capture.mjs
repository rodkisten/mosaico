import process from "node:process";
import { join } from "node:path";
import { homedir } from "node:os";
import { lstat } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

import { loadPrismaExecutorConfig } from "../src/prisma-executor-config.ts";

import { createCaptureDiscovery } from "../src/prisma-capture-discovery.ts";

import { createOwnedCaptureExecutor } from "../src/prisma-capture-executor.ts";

import { createPrismaUnixRequest } from "../src/prisma-unix-client.ts";

import { createCaptureRuntime } from "../src/prisma-capture-runtime.ts";

import { createCaptureFence } from "../src/prisma-capture-fence.ts";

const controller = new AbortController();

const signal = controller.signal;

const intervalMs = 30_000;

process.once("SIGINT", () => controller.abort());
process.once("SIGTERM", () => controller.abort());

function log(event, fields = {}) {
  console.log(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      service: "prisma-capture",
      event,
      ...fields,
    }),
  );
}

async function main() {
  const mode = process.argv[2];

  if (
    process.argv.length !== 3 ||
    !["--check", "--once", "--watch"].includes(mode)
  ) {
    throw new Error("EXPLICIT_MODE_REQUIRED");
  }

  if (process.env.PRISMA_CAPTURE_LOCKED !== "1") {
    throw new Error("LOCK_REQUIRED");
  }

  const config = await loadPrismaExecutorConfig();

  // Development-only until production is
  // explicitly approved and validated.
  if (config.environment !== "development") {
    throw new Error("ENVIRONMENT_NOT_ENABLED");
  }

  const directory = join(
    homedir(),
    ".local/state/prisma-capture",
    config.environment,
  );

  const discovery = createCaptureDiscovery(config);

  await discovery.check(signal);

  const socket = await lstat(config.socket);

  if (!socket.isSocket()) {
    throw new Error("PRISMA_UNAVAILABLE");
  }

  const request = createPrismaUnixRequest(config.socket);

  const fence = createCaptureFence(request, config.environment);

  const daemon = await fence.check(signal);

  log("daemon-ready", {
    environment: daemon.environment,
    captureDomain: true,
  });

  const pending = await discovery.discover(signal);

  log("discovery-ready", {
    environment: config.environment,
    dueSources: pending.length,
    accounts: new Set(pending.map((source) => source.account_id)).size,
  });

  if (mode === "--check") {
    log("check-complete", {
      status: "ready",
      captureRequested: false,
      sessionCreated: false,
      persistenceRequested: false,
    });

    return;
  }

  const executor = createOwnedCaptureExecutor(fence.request);

  const runtime = await createCaptureRuntime({
    directory,
    discover: discovery.discover,
    execute: executor.execute,
  });

  log("runtime-ready", runtime.status());

  if (runtime.status().guard.quarantined) {
    throw new Error("SESSION_CLEANUP_UNCERTAIN");
  }

  do {
    if (signal.aborted) break;

    // Revalidate the configured API environment
    // before selecting another source.
    await discovery.check(signal);

    await fence.check(signal);

    const result = await runtime.tick(signal);

    log("tick", {
      ...result,
      ...runtime.status(),
    });

    if (
      result.code === "SESSION_CLEANUP_UNCERTAIN" ||
      executor.status().quarantined
    ) {
      throw new Error("SESSION_CLEANUP_UNCERTAIN");
    }

    if (mode === "--once") break;

    if (signal.aborted) break;

    await sleep(intervalMs, undefined, {
      signal,
    }).catch((error) => {
      if (!signal.aborted) throw error;
    });
  } while (!signal.aborted);

  log("stopped", {
    cancelled: signal.aborted,
    ...runtime.status(),
  });
}

const safeReasons = new Set([
  "EXPLICIT_MODE_REQUIRED",
  "LOCK_REQUIRED",
  "CONFIGURATION_REQUIRED",
  "INVALID_ENVIRONMENT",
  "INVALID_TOKEN_FILE",
  "ENVIRONMENT_NOT_ENABLED",
  "ENVIRONMENT_MISMATCH",
  "API_UNAVAILABLE",
  "AUTHORIZATION_FAILED",
  "PRISMA_UNAVAILABLE",
  "DAEMON_UNAVAILABLE",
  "DAEMON_NOT_READY",
  "SESSION_CLEANUP_UNCERTAIN",
  "UNSAFE_STATE_DIRECTORY",
  "UNSAFE_STATE_FILE",
]);

main().catch((error) => {
  const reason = safeReasons.has(error?.message)
    ? error.message
    : "RUNTIME_UNAVAILABLE";

  log("stopped", {
    reason,
    cancelled: signal.aborted,
  });

  process.exitCode =
    reason === "SESSION_CLEANUP_UNCERTAIN" ? 78 : signal.aborted ? 0 : 1;
});
