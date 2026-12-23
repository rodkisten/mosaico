import { openAsBlob } from "node:fs";
import { lstat } from "node:fs/promises";
import { join } from "node:path";
import { normalizePresentation } from "./presentation.mjs";

const METHODS = {
  video: ["sendVideo", "video", "media.mp4"],
  audio: ["sendAudio", "audio", "media.mp3"],
  document: ["sendDocument", "document", "media.bin"],
};

async function readResponse(response) {
  const reader = response.body?.getReader();

  if (!reader) throw new Error("EMPTY_RESPONSE");

  const decoder = new TextDecoder("utf-8", {
    fatal: true,
  });

  let bytes = 0;
  let text = "";

  try {
    while (true) {
      const chunk = await reader.read();

      if (chunk.done) break;

      bytes += chunk.value.byteLength;

      if (bytes > 65536) {
        throw new Error("RESPONSE_TOO_LARGE");
      }

      text += decoder.decode(chunk.value, {
        stream: true,
      });
    }

    return JSON.parse(text + decoder.decode());
  } finally {
    try {
      await reader.cancel();
    } catch {
      // Transport already closed.
    }

    reader.releaseLock();
  }
}

export function createLocalTelegramSender({
  config,
  jobStore,
  transport = fetch,
}) {
  if (
    config.telegramOrigin !== "http://127.0.0.1:18082" ||
    !/^\d{5,20}:[A-Za-z0-9_-]{20,100}$/.test(config.botToken)
  ) {
    throw new Error("TELEGRAM_CONFIG_INVALID");
  }

  return async function send(delivery) {
    let form;
    let method;
    let chatId;
    let threadId;

    try {
      if (!/^[a-f0-9]{64}$/.test(delivery.job_id)) {
        throw new Error("JOB_INVALID");
      }

      if (!/^-?\d{1,20}(?::[1-9]\d{0,15})?$/.test(delivery.destination)) {
        throw new Error("DESTINATION_INVALID");
      }

      [chatId, threadId] = delivery.destination.split(":");

      if (!Number.isSafeInteger(Number(chatId)) || Number(chatId) === 0) {
        throw new Error("CHAT_ID_INVALID");
      }

      const job = jobStore.status(delivery.job_id);

      if (
        job.state !== "ready" ||
        job.bytes <= 50 * 1024 ** 2 ||
        job.bytes > 2_000_000_000
      ) {
        throw new Error("MEDIA_NOT_READY");
      }

      const presentation = normalizePresentation(
        JSON.parse(delivery.presentation_json),
      );

      const path = join(config.spool, `${delivery.job_id}.media`);

      const info = await lstat(path);

      if (
        !info.isFile() ||
        info.isSymbolicLink() ||
        info.size !== job.bytes ||
        (info.mode & 0o077) !== 0 ||
        info.uid !== process.getuid()
      ) {
        throw new Error("MEDIA_INVALID");
      }

      const [apiMethod, field, filename] = METHODS[presentation.mediaType];

      method = apiMethod;

      const file = await openAsBlob(path);

      form = new FormData();

      form.set("chat_id", chatId);

      if (threadId) {
        form.set("message_thread_id", threadId);
      }

      form.set("caption", presentation.caption);

      if (presentation.parseMode) {
        form.set("parse_mode", presentation.parseMode);
      }

      if (presentation.mediaType === "video") {
        form.set("width", String(presentation.width));
        form.set("height", String(presentation.height));
        form.set("supports_streaming", "true");
      }

      if (
        presentation.duration !== null &&
        presentation.mediaType !== "document"
      ) {
        form.set("duration", String(presentation.duration));
      }

      form.set(field, file, filename);
    } catch {
      return {
        ok: false,
        definitive: true,
      };
    }

    try {
      const response = await transport(
        `${config.telegramOrigin}/bot${config.botToken}/${method}`,
        {
          method: "POST",
          body: form,
          redirect: "manual",
          signal: AbortSignal.timeout(600_000),
        },
      );

      const body = await readResponse(response);

      if (
        response.status === 200 &&
        body?.ok === true &&
        Number.isSafeInteger(body.result?.message_id) &&
        body.result.message_id > 0 &&
        String(body.result.chat?.id) === chatId &&
        (!threadId || String(body.result.message_thread_id) === threadId)
      ) {
        return {
          ok: true,
          messageId: body.result.message_id,
        };
      }

      return {
        ok: false,
        definitive:
          [400, 401, 403, 404, 429].includes(response.status) &&
          body?.ok === false &&
          body.error_code === response.status,
      };
    } catch {
      return {
        ok: false,
        definitive: false,
      };
    }
  };
}
