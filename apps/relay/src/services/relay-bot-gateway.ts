import { RELAY_BOT_THRESHOLD_BYTES } from "./media-transport-policy";

export interface RelayBotGatewayConfig {
  origin: string;
  token: string;
  accessClientId: string;
  accessClientSecret: string;
}

export interface RelayBotGatewayEnvironment {
  RELAY_BOT_ENABLED?: string;
  RELAY_BOT_ORIGIN?: string;
  RELAY_BOT_TOKEN?: string;
  RELAY_BOT_ACCESS_CLIENT_ID?: string;
  RELAY_BOT_ACCESS_CLIENT_SECRET?: string;
}

export const RELAY_BOT_MAX_BYTES = 2_000_000_000;

export type GatewayHealth =
  | { available: true; protocol: 1 }
  | {
      available: false;
      reason:
        | "DISABLED"
        | "CONFIG_INVALID"
        | "UNAVAILABLE"
        | "CONTRACT_INVALID";
    };

function validSecret(value?: string): value is string {
  return Boolean(
    value && value.length >= 16 && value.length <= 4096 && !/\s/.test(value),
  );
}

export function readGatewayConfig(
  env: RelayBotGatewayEnvironment,
): RelayBotGatewayConfig | null {
  if (env.RELAY_BOT_ENABLED !== "true") return null;

  if (
    !validSecret(env.RELAY_BOT_TOKEN) ||
    !validSecret(env.RELAY_BOT_ACCESS_CLIENT_ID) ||
    !validSecret(env.RELAY_BOT_ACCESS_CLIENT_SECRET)
  ) {
    return null;
  }

  let url: URL;

  try {
    url = new URL(env.RELAY_BOT_ORIGIN || "");
  } catch {
    return null;
  }

  if (
    url.protocol !== "https:" ||
    url.hostname !== "relay-bot.migos.club" ||
    url.username ||
    url.password ||
    url.port ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    return null;
  }

  return {
    origin: url.origin,
    token: env.RELAY_BOT_TOKEN,
    accessClientId: env.RELAY_BOT_ACCESS_CLIENT_ID,
    accessClientSecret: env.RELAY_BOT_ACCESS_CLIENT_SECRET,
  };
}

export function isGatewayMediaSize(bytes: number): boolean {
  return (
    Number.isSafeInteger(bytes) &&
    bytes > RELAY_BOT_THRESHOLD_BYTES &&
    bytes <= RELAY_BOT_MAX_BYTES
  );
}

export function gatewayHeaders(config: RelayBotGatewayConfig): Headers {
  return new Headers({
    Authorization: `Bearer ${config.token}`,
    "CF-Access-Client-Id": config.accessClientId,
    "CF-Access-Client-Secret": config.accessClientSecret,
    Accept: "application/json",
  });
}

async function readBoundedJson(response: Response): Promise<unknown> {
  const type = response.headers.get("content-type") || "";

  if (!/^application\/json(?:\s*;|$)/i.test(type)) {
    await response.body?.cancel();
    throw new Error("CONTRACT_INVALID");
  }

  const reader = response.body?.getReader();

  if (!reader) throw new Error("CONTRACT_INVALID");

  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let body = "";

  try {
    while (true) {
      const result = await reader.read();
      if (result.done) break;

      bytes += result.value.byteLength;

      if (bytes > 4096) {
        throw new Error("CONTRACT_INVALID");
      }

      body += decoder.decode(result.value, { stream: true });
    }

    body += decoder.decode();

    return JSON.parse(body);
  } finally {
    try {
      await reader.cancel();
    } catch {
      // The transport may already be closed.
    }

    reader.releaseLock();
  }
}

export async function checkRelayBotGateway(
  env: RelayBotGatewayEnvironment,
  transport: typeof fetch = fetch,
): Promise<GatewayHealth> {
  if (env.RELAY_BOT_ENABLED !== "true") {
    return { available: false, reason: "DISABLED" };
  }

  const config = readGatewayConfig(env);

  if (!config) {
    return { available: false, reason: "CONFIG_INVALID" };
  }

  const signal = AbortSignal.timeout(5000);

  let response: Response;

  try {
    response = await transport(`${config.origin}/v1/health`, {
      method: "GET",
      headers: gatewayHeaders(config),
      redirect: "manual",
      signal,
    });
  } catch {
    return { available: false, reason: "UNAVAILABLE" };
  }

  if (response.status !== 200) {
    try {
      await response.body?.cancel();
    } catch {
      // Never expose remote transport errors.
    }

    return { available: false, reason: "UNAVAILABLE" };
  }

  try {
    const data = await readBoundedJson(response);

    signal.throwIfAborted();

    if (
      !data ||
      typeof data !== "object" ||
      !("ok" in data) ||
      data.ok !== true ||
      !("protocol" in data) ||
      data.protocol !== 1 ||
      !("telegramReady" in data) ||
      data.telegramReady !== true ||
      !("storageReady" in data) ||
      data.storageReady !== true
    ) {
      return { available: false, reason: "CONTRACT_INVALID" };
    }

    return { available: true, protocol: 1 };
  } catch {
    return { available: false, reason: "CONTRACT_INVALID" };
  }
}
