import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { PrismaDomainTransport } from "../src/prisma-domain-transport.ts";
import { createPrismaUnixRequest } from "../src/prisma-unix-client.ts";
import { PrismaQueueClient } from "../src/prisma-operation-client.ts";
import { PrismaOperationExecutor } from "../src/prisma-operation-executor.ts";
import { PrismaRateLimitError } from "../src/prisma-rate-limit.ts";

async function getToken() {
  const path = process.env.MOSAICO_API_TOKEN_FILE;
  if (!path) throw new Error("CONFIGURATION_REQUIRED");
  const info = await stat(path);
  if (!info.isFile() || (info.mode & 0o077) !== 0 || info.size > 4096) {
    throw new Error("INVALID_TOKEN_FILE");
  }
  const token = (await readFile(path, "utf8")).trim();
  if (token.length < 32 || /\s/.test(token)) {
    throw new Error("INVALID_TOKEN_FILE");
  }
  return token;
}

async function main() {
  if (process.argv.length !== 3 || process.argv[2] !== "--once") {
    throw new Error("EXPLICIT_ONCE_REQUIRED");
  }
  const sessionId = process.env.PRISMA_SESSION_ID;
  if (!sessionId) throw new Error("CONFIGURATION_REQUIRED");
  const token = await getToken();
  const origin = "https://mosaico.migos.club";
  const path =
    process.env.PRISMA_SESSION_SOCKET ??
    join(homedir(), ".local/state/prisma-selkies/sessions/sessions.sock");
  const transport = new PrismaDomainTransport(
    createPrismaUnixRequest(path),
    sessionId,
  );
  const queue = new PrismaQueueClient((route, method, body, lease) =>
    fetch(origin + "/v1" + route, {
      method,
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        ...(lease ? { "X-Operation-Lease": lease } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }),
  );
  // Durable queue claims and dispatch fences reject persisted cooldowns.
  // Transport rate-limit errors are persisted through result after a claim.
  const executor = new PrismaOperationExecutor(
    queue,
    transport,
    async () => {},
  );
  const result = await executor.runNext();
  console.log(JSON.stringify(result));
}

main().catch((error) => {
  const limited = error instanceof PrismaRateLimitError;
  console.error(
    JSON.stringify({
      status: limited ? "cooldown" : "unavailable",
      ...(limited ? { retryAt: error.until } : {}),
    }),
  );
  process.exitCode = limited ? 75 : 1;
});
