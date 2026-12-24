import { CaptureRelayError, relayHttpError } from "./capture-relay-errors";
import { z } from "zod";
import type { RelayStatus } from "./capture-relay-repository";

const destinationSchema = z
  .string()
  .regex(/^-?\d+(?::\d+)?$/)
  .max(80);

const inputSchema = z.object({
  tweetId: z.string().regex(/^\d{1,20}$/),
  destination: destinationSchema,
});

const statusSchema = z.enum([
  "queued",
  "processing",
  "retry",
  "sent",
  "uncertain",
  "failed",
  "cancelled",
]);

const jobSchema = z.object({
  id: z.uuid(),
  url: z.string().max(2048),
  destination: destinationSchema,
  status: statusSchema,
  sentAt: z.number().int().positive().nullable(),
});

export type RelayInput = z.infer<typeof inputSchema>;

export interface RelayResult {
  id: string;
  status: RelayStatus;
}

export interface CaptureRelayClient {
  defaultDestination?(): Promise<string>;

  submit(input: RelayInput): Promise<RelayResult>;

  status(input: RelayInput, id: string): Promise<RelayResult>;
}

function parseInput(value: unknown): RelayInput {
  const result = inputSchema.safeParse(value);

  if (!result.success) {
    throw new CaptureRelayError("RELAY_INPUT_INVALID");
  }

  return result.data;
}

function parseContract<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);

  if (!result.success) {
    throw new CaptureRelayError("RELAY_CONTRACT_INVALID");
  }

  return result.data;
}

function identity(value: string): string | null {
  try {
    const url = new URL(value);

    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      !["x.com", "twitter.com", "www.x.com", "www.twitter.com"].includes(
        url.hostname,
      )
    ) {
      return null;
    }

    return (
      /^\/(?:[a-zA-Z0-9_]{1,15}|i\/web)\/status\/(\d{1,20})\/?$/.exec(
        url.pathname,
      )?.[1] ?? null
    );
  } catch {
    return null;
  }
}

async function readJson(response: Response) {
  const limit = 128 * 1024;

  if (
    !response.headers.get("Content-Type")?.includes("application/json") ||
    Number(response.headers.get("Content-Length")) > limit ||
    !response.body
  ) {
    throw new CaptureRelayError("RELAY_CONTRACT_INVALID");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();

  let bytes = 0;
  let text = "";

  try {
    while (true) {
      const chunk = await reader.read();

      if (chunk.done) break;

      bytes += chunk.value.byteLength;

      if (bytes > limit) {
        throw new CaptureRelayError("RELAY_CONTRACT_INVALID");
      }

      text += decoder.decode(chunk.value, {
        stream: true,
      });
    }

    text += decoder.decode();

    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new CaptureRelayError("RELAY_CONTRACT_INVALID");
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function validateJob(
  value: unknown,
  input: RelayInput,
  expectedId?: string,
): RelayResult {
  const job = parseContract(jobSchema, value);

  if (
    identity(job.url) !== input.tweetId ||
    job.destination !== input.destination ||
    (expectedId && expectedId !== job.id) ||
    (job.status === "sent" && job.sentAt === null)
  ) {
    throw new CaptureRelayError("RELAY_CONTRACT_INVALID");
  }

  return {
    id: job.id,
    status: job.status,
  };
}

export function createCaptureRelayClient(
  binding: Fetcher,
  token: string,
): CaptureRelayClient {
  if (
    !binding ||
    typeof binding.fetch !== "function" ||
    !token ||
    token.length > 4096 ||
    /\s/.test(token)
  ) {
    throw Error("RELAY_UNAVAILABLE");
  }

  async function request(
    path: string,
    body: unknown,
    expectedStatus: number,
    method: "GET" | "POST" = "POST",
  ) {
    const signal = AbortSignal.timeout(10_000);

    const url = "https://relay.internal" + path;
    const options = {
      redirect: "manual" as const,
      signal,
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
    };

    const request =
      method === "GET"
        ? new Request(url, {
            ...options,
            method: "GET",
          })
        : new Request(url, {
            ...options,
            method: "POST",
            body: JSON.stringify(body),
          });

    const response = await binding.fetch(request);

    if (response.status !== expectedStatus) {
      await response.body?.cancel().catch(() => {});
      throw relayHttpError(
        response.status,
        response.headers.get("Retry-After"),
      );
    }

    const result = await readJson(response);

    signal.throwIfAborted();

    return result;
  }

  return {
    async defaultDestination() {
      const payload = await request(
        "/relay/destination/default",
        undefined,
        200,
        "GET",
      );

      return parseContract(
        z
          .object({
            ok: z.literal(true),
            destinationId: destinationSchema,
          })
          .strict(),
        payload,
      ).destinationId;
    },

    async submit(value) {
      const input = parseInput(value);

      const payload = await request(
        "/relay/queue",
        {
          destination: input.destination,
          items: [
            {
              url: `https://x.com/i/status/${input.tweetId}`,
              action: "manual",
            },
          ],
        },
        202,
      );

      const result = parseContract(
        z.object({
          ok: z.literal(true),
          accepted: z.literal(true),
          destination: destinationSchema,
          jobs: z.array(jobSchema).length(1),
        }),
        payload,
      );

      if (result.destination !== input.destination) {
        throw new CaptureRelayError("RELAY_CONTRACT_INVALID");
      }

      return validateJob(result.jobs[0], input);
    },

    async status(value, jobId) {
      const input = parseInput(value);
      const id = parseContract(z.uuid(), jobId);

      const payload = await request("/relay/queue/status", { ids: [id] }, 200);

      const result = parseContract(
        z.object({
          ok: z.literal(true),
          jobs: z.array(jobSchema).max(1),
          missing: z.array(z.uuid()).max(1),
        }),
        payload,
      );

      if (
        result.jobs.length === 0 &&
        result.missing.length === 1 &&
        result.missing[0] === id
      ) {
        throw new CaptureRelayError("RELAY_JOB_MISSING");
      }

      if (result.jobs.length !== 1 || result.missing.length !== 0) {
        throw new CaptureRelayError("RELAY_CONTRACT_INVALID");
      }

      return validateJob(result.jobs[0], input, id);
    },
  };
}
