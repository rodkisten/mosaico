import process from "node:process";
import { z } from "zod";
import { PrismaDomainTransport } from "../src/prisma-domain-transport.ts";
import { createPrismaUnixRequest } from "../src/prisma-unix-client.ts";
import { PrismaQueueClient } from "../src/prisma-operation-client.ts";
import { PrismaOperationExecutor } from "../src/prisma-operation-executor.ts";
import { PrismaRateLimitError } from "../src/prisma-rate-limit.ts";
import { loadPrismaExecutorConfig } from "../src/prisma-executor-config.ts";

const safeReasons = new Set([
  "CONFIGURATION_REQUIRED",
  "INVALID_ENVIRONMENT",
  "INVALID_TOKEN_FILE",
  "EXPLICIT_MODE_REQUIRED",
  "OPERATION_REQUIRED",
  "ENVIRONMENT_MISMATCH",
  "API_UNAVAILABLE",
  "API_AUTHORIZATION_REQUIRED",
  "CONTRACT_UNAVAILABLE",
  "CONTRACT_DRIFT",
  "ACCOUNT_MISMATCH",
  "TRANSPORT_UNAVAILABLE",
  "PROVIDER_UNAVAILABLE",
  "ORIGIN_MISMATCH",
  "CLIENT_UNAVAILABLE",
  "PRISMA_UNAVAILABLE",
  "PRISMA_PROTOCOL_ERROR",
]);

async function checkApi(config) {
  const response = await fetch(config.origin + "/health", {
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("API_UNAVAILABLE");
  const health = await response.json();
  if (health.environment !== config.environment) {
    throw new Error("ENVIRONMENT_MISMATCH");
  }
  if (health.status !== "ok" || health.database !== "ok") {
    throw new Error("API_UNAVAILABLE");
  }
  const lists = await fetch(config.origin + "/v1/lists?limit=1", {
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: { Authorization: "Bearer " + config.token },
  });
  if (!lists.ok) throw new Error("API_AUTHORIZATION_REQUIRED");
  await lists.body?.cancel();
}

function guardedRequest(config) {
  const request = createPrismaUnixRequest(config.socket);
  return async (operation, params) => {
    const result = await request(operation, params);
    if (operation !== "mosaico.list.identity") return result;
    if (result?.code !== "OK") {
      throw new Error(
        safeReasons.has(result?.code) ? result.code : "PROVIDER_UNAVAILABLE",
      );
    }
    if (result.environment !== config.environment) {
      throw new Error("ENVIRONMENT_MISMATCH");
    }
    return result;
  };
}

async function main() {
  const mode = process.argv[2];
  if (process.argv.length !== 3 || !["--check", "--once"].includes(mode)) {
    throw new Error("EXPLICIT_MODE_REQUIRED");
  }
  const sessionId = process.env.PRISMA_SESSION_ID;
  if (!sessionId || !z.uuid().safeParse(sessionId).success) {
    throw new Error("CONFIGURATION_REQUIRED");
  }
  const operationId = process.env.PRISMA_OPERATION_ID;
  if (mode === "--once" && !z.uuid().safeParse(operationId).success) {
    throw new Error("OPERATION_REQUIRED");
  }
  const config = await loadPrismaExecutorConfig();
  await checkApi(config);
  const transport = new PrismaDomainTransport(
    guardedRequest(config),
    sessionId,
  );

  if (mode === "--check") {
    await transport.accountId();
    console.log(
      JSON.stringify({ status: "ready", environment: config.environment }),
    );
    return;
  }

  const queue = new PrismaQueueClient((route, method, body, lease) =>
    fetch(config.origin + "/v1" + route, {
      method,
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: "Bearer " + config.token,
        "Content-Type": "application/json",
        ...(lease ? { "X-Operation-Lease": lease } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }),
  );
  const executor = new PrismaOperationExecutor(
    queue,
    transport,
    async () => {},
  );
  const result = await executor.runNext(operationId);
  console.log(JSON.stringify({ ...result, environment: config.environment }));
}

main().catch((error) => {
  const limited = error instanceof PrismaRateLimitError;
  console.error(
    JSON.stringify({
      status: limited ? "cooldown" : "unavailable",
      ...(limited ? { retryAt: error.until } : {}),
      ...(!limited && safeReasons.has(error?.message)
        ? { reason: error.message }
        : {}),
    }),
  );
  process.exitCode = limited ? 75 : 1;
});
