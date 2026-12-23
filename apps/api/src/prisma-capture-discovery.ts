import { z } from "zod";

import type { CaptureSource } from "./prisma-capture-scheduler.ts";

const origins = {
  development: "https://dev.mosaico.migos.club",
  production: "https://mosaico.migos.club",
} as const;

const numericId = z.string().regex(/^\d{1,30}$/);

const sourceSchema = z.object({
  account_id: numericId,
  source_id: z.string().regex(/^(likes|bookmarks|list:\d{1,30})$/),
  kind: z.enum(["likes", "bookmarks", "list"]),
  list_id: numericId.nullable(),
  cursor: z.string().max(4096).nullable(),
  next_run_at: z.number().int().nullable(),
});

const discoverySchema = z.object({
  items: z.array(sourceSchema).max(50),
});

const healthSchema = z.object({
  status: z.literal("ok"),
  database: z.literal("ok"),
  environment: z.enum(["development", "production"]),
});

export type DiscoveryConfig = {
  environment: keyof typeof origins;
  origin: string;
  token: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

const maxResponseBytes = 512 * 1024;

async function readBoundedJson(
  response: Response,
  signal: AbortSignal,
): Promise<unknown> {
  const declared = Number(response.headers.get("content-length"));

  if (Number.isFinite(declared) && declared > maxResponseBytes) {
    await response.body?.cancel().catch(() => {});
    throw new Error("RESPONSE_TOO_LARGE");
  }

  if (!response.body) {
    throw new Error("INVALID_RESPONSE");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", {
    fatal: true,
  });

  let bytes = 0;
  let text = "";

  try {
    while (true) {
      signal.throwIfAborted();

      const chunk = await reader.read();

      signal.throwIfAborted();

      if (chunk.done) break;

      bytes += chunk.value.byteLength;

      if (bytes > maxResponseBytes) {
        throw new Error("RESPONSE_TOO_LARGE");
      }

      text += decoder.decode(chunk.value, {
        stream: true,
      });
    }

    text += decoder.decode();

    return JSON.parse(text);
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function validateDiscoveryConfig(config: DiscoveryConfig) {
  if (
    !Object.hasOwn(origins, config.environment) ||
    origins[config.environment] !== config.origin
  ) {
    throw new Error("ENVIRONMENT_MISMATCH");
  }

  if (
    typeof config.token !== "string" ||
    config.token.length < 32 ||
    config.token.length > 4096 ||
    /\s/.test(config.token)
  ) {
    throw new Error("INVALID_TOKEN");
  }

  const timeoutMs = config.timeoutMs ?? 10_000;

  if (
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 100 ||
    timeoutMs > 30_000
  ) {
    throw new Error("INVALID_TIMEOUT");
  }

  return timeoutMs;
}

export function createCaptureDiscovery(config: DiscoveryConfig) {
  const timeoutMs = validateDiscoveryConfig(config);
  const fetchImpl = config.fetchImpl ?? fetch;
  const origin = config.origin;
  const token = config.token;
  const environment = config.environment;

  async function request(path: string, signal?: AbortSignal) {
    const deadline = AbortSignal.timeout(timeoutMs);

    const combined = signal ? AbortSignal.any([signal, deadline]) : deadline;

    combined.throwIfAborted();

    const response = await fetchImpl(origin + path, {
      method: "GET",
      redirect: "error",
      cache: "no-store",
      signal: combined,
      headers: {
        Accept: "application/json",
        ...(path === "/health"
          ? {}
          : {
              Authorization: "Bearer " + token,
            }),
      },
    });

    if (!response.ok) {
      await response.body?.cancel().catch(() => {});

      throw new Error(
        response.status === 401 || response.status === 403
          ? "AUTHORIZATION_FAILED"
          : "API_UNAVAILABLE",
      );
    }

    return readBoundedJson(response, combined);
  }

  async function check(signal?: AbortSignal) {
    const raw = await request("/health", signal);
    const parsed = healthSchema.safeParse(raw);

    if (!parsed.success) {
      throw new Error("API_UNAVAILABLE");
    }

    if (parsed.data.environment !== environment) {
      throw new Error("ENVIRONMENT_MISMATCH");
    }

    return {
      ready: true,
      environment,
    };
  }

  async function discover(signal?: AbortSignal): Promise<CaptureSource[]> {
    const raw = await request("/v1/captures/due?limit=50", signal);

    const parsed = discoverySchema.safeParse(raw);

    if (!parsed.success) {
      throw new Error("INVALID_DISCOVERY");
    }

    const keys = new Set<string>();
    const sources: CaptureSource[] = [];

    for (const item of parsed.data.items) {
      const expected =
        item.kind === "list" ? "list:" + item.list_id : item.kind;

      if (
        item.source_id !== expected ||
        (item.kind === "list" && !item.list_id) ||
        (item.kind !== "list" && item.list_id !== null)
      ) {
        throw new Error("INVALID_DISCOVERY");
      }

      const key = item.account_id + ":" + item.source_id;

      if (keys.has(key)) {
        throw new Error("INVALID_DISCOVERY");
      }

      keys.add(key);

      sources.push({
        account_id: item.account_id,
        source_id: item.source_id,
      });
    }

    return sources;
  }

  return { check, discover };
}
