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

export interface GatewayJobInput {
  chatId: string;
  fileId: string;
  idempotencyKey: string;
}

export type GatewayJobState =
  | "pending"
  | "sending"
  | "delivered"
  | "uncertain"
  | "rejected";

export interface GatewayJob {
  id: string;
  chatId: string;
  fileId: string;
  state: GatewayJobState;
  messageId?: number;
  telegramFileId?: string;
  telegramFileUniqueId?: string;
}

export type GatewayJobResult =
  | { status: "accepted"; job: GatewayJob }
  | {
      status:
        | "disabled"
        | "invalid"
        | "conflict"
        | "not_found"
        | "unavailable"
        | "uncertain";
    };

const GATEWAY_JOB_ID = /^[a-f0-9]{64}$/;

function validGatewayJobInput(input: GatewayJobInput): boolean {
  return (
    /^-?\d{1,20}$/.test(input.chatId) &&
    input.fileId.length > 0 &&
    input.fileId.length < 1024 &&
    /^[A-Za-z0-9._:-]{8,160}$/.test(input.idempotencyKey)
  );
}

function isGatewayJobState(value: unknown): value is GatewayJobState {
  return (
    value === "pending" ||
    value === "sending" ||
    value === "delivered" ||
    value === "uncertain" ||
    value === "rejected"
  );
}

function isOptionalFileId(value: unknown): boolean {
  return (
    value === undefined ||
    (typeof value === "string" && value.length > 0 && value.length < 1024)
  );
}

function isGatewayJob(value: unknown): value is GatewayJob {
  if (!value || typeof value !== "object") return false;

  const job = value as Record<string, unknown>;

  return (
    typeof job.id === "string" &&
    GATEWAY_JOB_ID.test(job.id) &&
    typeof job.chatId === "string" &&
    /^-?\d{1,20}$/.test(job.chatId) &&
    typeof job.fileId === "string" &&
    job.fileId.length > 0 &&
    job.fileId.length < 1024 &&
    isGatewayJobState(job.state) &&
    (job.messageId === undefined ||
      (typeof job.messageId === "number" &&
        Number.isSafeInteger(job.messageId) &&
        job.messageId > 0)) &&
    isOptionalFileId(job.telegramFileId) &&
    isOptionalFileId(job.telegramFileUniqueId)
  );
}

function parseGatewayJob(value: unknown): GatewayJob | null {
  if (!value || typeof value !== "object") return null;

  const body = value as Record<string, unknown>;

  if (body.ok !== true || !isGatewayJob(body.job)) return null;

  const job = body.job;

  if (job.state === "delivered" && job.messageId === undefined) {
    return null;
  }

  return job;
}

export async function gatewayJobId(key: string): Promise<string> {
  const bytes = new TextEncoder().encode(key);
  const digest = await crypto.subtle.digest("SHA-256", bytes);

  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

interface GatewayJobRequest {
  method: "GET" | "POST";
  id: string;
  input?: GatewayJobInput;
}

function ambiguousResult(method: "GET" | "POST"): GatewayJobResult {
  return {
    status: method === "POST" ? "uncertain" : "unavailable",
  };
}

function classifyGatewayStatus(
  status: number,
  method: "GET" | "POST",
): GatewayJobResult {
  if (status === 409 && method === "POST") {
    return { status: "conflict" };
  }

  if (status === 404 && method === "GET") {
    return { status: "not_found" };
  }

  if (status === 400 && method === "POST") {
    return { status: "invalid" };
  }

  return ambiguousResult(method);
}

function gatewayJobMatches(
  job: GatewayJob,
  request: GatewayJobRequest,
): boolean {
  if (job.id !== request.id) return false;

  const input = request.input;

  return !input || (job.chatId === input.chatId && job.fileId === input.fileId);
}

async function requestGatewayJob(
  config: RelayBotGatewayConfig,
  request: GatewayJobRequest,
  transport: typeof fetch,
): Promise<GatewayJobResult> {
  const headers = gatewayHeaders(config);
  const signal = AbortSignal.timeout(request.method === "POST" ? 40000 : 5000);

  const path =
    request.method === "POST" ? "/v1/jobs" : "/v1/jobs/" + request.id;

  if (request.input) {
    headers.set("Content-Type", "application/json");
  }

  try {
    const response = await transport(config.origin + path, {
      method: request.method,
      headers,
      redirect: "manual",
      signal,
      body: request.input ? JSON.stringify(request.input) : undefined,
    });

    if (response.status !== 200 && response.status !== 201) {
      await response.body?.cancel().catch(() => undefined);
      return classifyGatewayStatus(response.status, request.method);
    }

    const job = parseGatewayJob(await readBoundedJson(response));

    signal.throwIfAborted();

    if (!job || !gatewayJobMatches(job, request)) {
      return ambiguousResult(request.method);
    }

    return { status: "accepted", job };
  } catch {
    return ambiguousResult(request.method);
  }
}

export async function submitGatewayJob(
  env: RelayBotGatewayEnvironment,
  input: GatewayJobInput,
  transport: typeof fetch = fetch,
): Promise<GatewayJobResult> {
  if (env.RELAY_BOT_ENABLED !== "true") {
    return { status: "disabled" };
  }

  const config = readGatewayConfig(env);

  if (!config || !validGatewayJobInput(input)) {
    return { status: "invalid" };
  }

  return requestGatewayJob(
    config,
    {
      method: "POST",
      id: await gatewayJobId(input.idempotencyKey),
      input,
    },
    transport,
  );
}

export async function readGatewayJob(
  env: RelayBotGatewayEnvironment,
  id: string,
  transport: typeof fetch = fetch,
): Promise<GatewayJobResult> {
  if (env.RELAY_BOT_ENABLED !== "true") {
    return { status: "disabled" };
  }

  const config = readGatewayConfig(env);

  if (!config || !GATEWAY_JOB_ID.test(id)) {
    return { status: "invalid" };
  }

  return requestGatewayJob(config, { method: "GET", id }, transport);
}
