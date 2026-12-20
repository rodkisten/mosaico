import { readFile, lstat } from "node:fs/promises";
import { join } from "node:path";
import { homedir } from "node:os";

const environments = {
  development: {
    origin: "https://dev.mosaico.migos.club",
    tokenFile: "mosaico-api-dev-token",
  },
  production: {
    origin: "https://mosaico.migos.club",
    tokenFile: "mosaico-api-token",
  },
} as const;

async function readProtected(path: string) {
  const info = await lstat(path).catch(() => null);
  if (!info?.isFile() || (info.mode & 0o077) !== 0 || info.size > 4096) {
    throw new Error("CONFIGURATION_REQUIRED");
  }
  return (await readFile(path, "utf8")).trim();
}

export async function loadPrismaExecutorConfig(
  directory = join(homedir(), ".local/state/prisma-selkies/sessions"),
) {
  const environment = await readProtected(
    join(directory, "mosaico-environment"),
  );
  if (environment !== "development" && environment !== "production") {
    throw new Error("INVALID_ENVIRONMENT");
  }
  const configuration = environments[environment];
  const token = await readProtected(join(directory, configuration.tokenFile));
  if (token.length < 32 || /\s/.test(token)) {
    throw new Error("INVALID_TOKEN_FILE");
  }
  return {
    environment,
    origin: configuration.origin,
    token,
    socket: join(directory, "sessions.sock"),
  };
}
