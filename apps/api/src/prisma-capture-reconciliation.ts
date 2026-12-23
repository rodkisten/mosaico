import { z } from "zod";

import { createCaptureFence } from "./prisma-capture-fence.ts";

import type { DomainRequest } from "./prisma-domain-transport.ts";

import type { CaptureSource } from "./prisma-capture-scheduler.ts";

const sourceId = z.string().regex(/^(likes|bookmarks|list:\d{1,30})$/);

const numericId = z.string().regex(/^\d{1,30}$/);

const sourceSchema = z.object({
  account_id: numericId,
  source_id: sourceId,
});

const leaseSchema = z
  .number()
  .int()
  .nonnegative()
  .max(Number.MAX_SAFE_INTEGER)
  .nullable();

const sourcesSchema = z.object({
  items: z
    .array(
      z.object({
        source_id: sourceId,
        lease_until: leaseSchema,
      }),
    )
    .max(5000),
});

const idleSchema = z.object({
  state: z.literal("running"),
  sessions: z.literal(0),
  busy: z.literal(0),
  manual: z.literal(0),
  draining: z.literal(0),
  networkCaptures: z.literal(0),
  mosaicoCaptureDomain: z.literal(true),
  mosaicoListEnvironment: z.literal("development"),
  contractRegistry: z.object({
    state: z.literal("ready"),
  }),
});

type Dependencies = {
  environment: "development" | "production";
  origin: string;
  token: string;
  request: DomainRequest;
  fetchImpl?: typeof fetch;
};

const maxBytes = 1024 * 1024;

async function readBoundedJson(response: Response) {
  const length = response.headers.get("content-length");

  if (length !== null && (!/^\d+$/.test(length) || Number(length) > maxBytes)) {
    throw new Error("RECOVERY_RESPONSE_TOO_LARGE");
  }

  if (!response.body) {
    throw new Error("RECOVERY_INVALID_RESPONSE");
  }

  const reader = response.body.getReader();

  const chunks: Uint8Array[] = [];

  let total = 0;

  try {
    while (true) {
      const result = await reader.read();

      if (result.done) break;

      total += result.value.byteLength;

      if (total > maxBytes) {
        throw new Error("RECOVERY_RESPONSE_TOO_LARGE");
      }

      chunks.push(result.value);
    }

    return JSON.parse(Buffer.concat(chunks, total).toString("utf8")) as unknown;
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export function createCaptureReconciliation(dependencies: Dependencies) {
  if (
    dependencies.environment !== "development" ||
    dependencies.origin !== "https://dev.mosaico.migos.club"
  ) {
    throw new Error("ENVIRONMENT_NOT_ENABLED");
  }

  if (
    typeof dependencies.token !== "string" ||
    dependencies.token.length < 32 ||
    dependencies.token.length > 4096 ||
    /\s/.test(dependencies.token)
  ) {
    throw new Error("INVALID_TOKEN_FILE");
  }

  const fetchImpl = dependencies.fetchImpl ?? fetch;

  const fence = createCaptureFence(
    dependencies.request,
    dependencies.environment,
  );

  async function assertIdle(signal: AbortSignal) {
    const raw = await dependencies.request("health", {}, signal);

    if (!idleSchema.safeParse(raw).success) {
      throw new Error("RECOVERY_DAEMON_NOT_IDLE");
    }
  }

  async function reconcile(input: CaptureSource) {
    const source = sourceSchema.parse(input);

    const signal = AbortSignal.timeout(15_000);

    await fence.check(signal);
    await assertIdle(signal);

    const url = new URL(
      "/v1/captures/" + encodeURIComponent(source.account_id) + "/sources",
      dependencies.origin,
    );

    const response = await fetchImpl(url, {
      method: "GET",
      redirect: "error",
      cache: "no-store",
      signal,
      headers: {
        accept: "application/json",
        authorization: "Bearer " + dependencies.token,
      },
    });

    if (!response.ok) {
      await response.body?.cancel().catch(() => {});

      throw new Error("RECOVERY_API_UNAVAILABLE");
    }

    const raw = await readBoundedJson(response);

    const parsed = sourcesSchema.safeParse(raw);

    if (!parsed.success) {
      throw new Error("RECOVERY_INVALID_RESPONSE");
    }

    const seen = new Set<string>();

    for (const item of parsed.data.items) {
      if (seen.has(item.source_id)) {
        throw new Error("RECOVERY_DUPLICATE_SOURCE");
      }

      seen.add(item.source_id);
    }

    const selected = parsed.data.items.find(
      (item) => item.source_id === source.source_id,
    );

    if (!selected) {
      throw new Error("RECOVERY_SOURCE_NOT_FOUND");
    }

    // Verify again after the remote read.
    await fence.check(signal);
    await assertIdle(signal);

    signal.throwIfAborted();

    return {
      daemonIdle: true,
      environmentVerified: true,
      sourceVerified: true,
      leaseUntil: selected.lease_until,
    };
  }

  return { reconcile };
}
