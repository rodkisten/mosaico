import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import {
  assertDestination,
  assertMediaSize,
  safeMediaFilename,
  type MediaPolicy,
} from "./media-policy.ts";
import type { SpooledMedia } from "./media-spool.ts";

export interface LocalUploadInput {
  chatId: string;
  threadId?: number;
  caption?: string;
  filename: string;
  media: SpooledMedia;
}

export interface LocalUploadConfig {
  apiOrigin: string;
  botToken: string;
  expectedBotId: string;
  policy: MediaPolicy;
}

export type LocalUploadResult =
  | { state: "delivered"; messageId: number }
  | { state: "uncertain" };

function localEndpoint(config: LocalUploadConfig): URL {
  const url = new URL(config.apiOrigin);

  if (
    url.protocol !== "http:" ||
    url.hostname !== "127.0.0.1" ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error("LOCAL_API_ORIGIN_INVALID");
  }

  if (
    !/^\d+:[A-Za-z0-9_-]+$/.test(config.botToken) ||
    config.botToken.split(":")[0] !== config.expectedBotId
  ) {
    throw new Error("STAGING_BOT_IDENTITY_INVALID");
  }

  return new URL("/bot" + config.botToken + "/sendDocument", url);
}

function multipartField(boundary: string, name: string, value: string): string {
  return (
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="${name}"\r\n\r\n` +
    value +
    "\r\n"
  );
}

function multipartEnvelope(input: LocalUploadInput) {
  const boundary = "relay-" + randomUUID();

  let fields = multipartField(boundary, "chat_id", input.chatId);

  if (input.threadId !== undefined) {
    fields += multipartField(
      boundary,
      "message_thread_id",
      String(input.threadId),
    );
  }

  if (input.caption !== undefined) {
    fields += multipartField(boundary, "caption", input.caption);
  }

  const filename = safeMediaFilename(input.filename);

  const prefix = Buffer.from(
    fields +
      `--${boundary}\r\n` +
      'Content-Disposition: form-data; name="document"; ' +
      `filename="${filename}"\r\n` +
      "Content-Type: application/octet-stream\r\n\r\n",
  );

  const suffix = Buffer.from(`\r\n--${boundary}--\r\n`);

  return { boundary, prefix, suffix };
}

async function* multipartChunks(path: string, prefix: Buffer, suffix: Buffer) {
  yield prefix;

  for await (const chunk of createReadStream(path)) {
    yield chunk;
  }

  yield suffix;
}

function messageId(value: unknown): number | null {
  if (!value || typeof value !== "object") return null;

  const body = value as {
    ok?: boolean;
    result?: { message_id?: number };
  };

  const id = body.result?.message_id;

  if (
    body.ok !== true ||
    typeof id !== "number" ||
    !Number.isSafeInteger(id) ||
    id <= 0
  ) {
    return null;
  }

  return id;
}

export async function uploadLocalMedia(
  config: LocalUploadConfig,
  input: LocalUploadInput,
  signal: AbortSignal,
): Promise<LocalUploadResult> {
  assertDestination(config.policy, input.chatId, input.threadId);

  assertMediaSize(config.policy, input.media.bytes);

  const endpoint = localEndpoint(config);
  const info = await stat(input.media.path);

  if (!info.isFile() || info.size !== input.media.bytes) {
    throw new Error("SPOOL_FILE_INVALID");
  }

  const { boundary, prefix, suffix } = multipartEnvelope(input);

  const stream = Readable.from(
    multipartChunks(input.media.path, prefix, suffix),
  );

  const init: RequestInit & { duplex: "half" } = {
    method: "POST",
    redirect: "error",
    signal,
    duplex: "half",
    headers: {
      "Content-Type": "multipart/form-data; boundary=" + boundary,
      "Content-Length": String(prefix.length + info.size + suffix.length),
    },
    body: Readable.toWeb(stream) as ReadableStream,
  };

  try {
    const response = await fetch(endpoint, init);

    if (!response.ok) {
      await response.body?.cancel();
      return { state: "uncertain" };
    }

    const id = messageId(await response.json());

    return id === null
      ? { state: "uncertain" }
      : { state: "delivered", messageId: id };
  } catch {
    return { state: "uncertain" };
  } finally {
    stream.destroy();
  }
}
