import { relayHttpError } from "./capture-relay-errors";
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
  submit(input: RelayInput): Promise<RelayResult>;

  status(input: RelayInput, id: string): Promise<RelayResult>;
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
    throw Error("INVALID_RELAY_RESPONSE");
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
        throw Error("RELAY_RESPONSE_TOO_LARGE");
      }

      text += decoder.decode(chunk.value, {
        stream: true,
      });
    }

    text += decoder.decode();

    return JSON.parse(text) as unknown;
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
  const job = jobSchema.parse(value);

  if (
    identity(job.url) !== input.tweetId ||
    job.destination !== input.destination ||
    (expectedId && expectedId !== job.id) ||
    (job.status === "sent" && job.sentAt === null)
  ) {
    throw Error("RELAY_JOB_MISMATCH");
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

  async function request(path: string, body: unknown, expectedStatus: number) {
    const signal = AbortSignal.timeout(10_000);

    const response = await binding.fetch(
      new Request("https://relay.internal" + path, {
        method: "POST",
        redirect: "manual",
        signal,
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(body),
      }),
    );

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
    async submit(value) {
      const input = inputSchema.parse(value);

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

      const result = z
        .object({
          ok: z.literal(true),
          accepted: z.literal(true),
          destination: destinationSchema,
          jobs: z.array(jobSchema).length(1),
        })
        .parse(payload);

      if (result.destination !== input.destination) {
        throw Error("RELAY_DESTINATION_MISMATCH");
      }

      return validateJob(result.jobs[0], input);
    },

    async status(value, jobId) {
      const input = inputSchema.parse(value);
      const id = z.uuid().parse(jobId);

      const payload = await request("/relay/queue/status", { ids: [id] }, 200);

      const result = z
        .object({
          ok: z.literal(true),
          jobs: z.array(jobSchema).length(1),
          missing: z.array(z.string()).length(0),
        })
        .parse(payload);

      return validateJob(result.jobs[0], input, id);
    },
  };
}
