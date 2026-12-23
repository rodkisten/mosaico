import { createHash, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { stat, statfs, access } from "node:fs/promises";
import { constants } from "node:fs";
import { isAbsolute } from "node:path";

export const PROTOCOL = 1;

export const MIN_FREE_BYTES = 3 * 1024 * 1024 * 1024;

export const MAX_MEDIA_BYTES = 2_000_000_000;

function digest(value) {
  return createHash("sha256").update(value).digest();
}

export function validToken(value) {
  return (
    typeof value === "string" &&
    value.length >= 32 &&
    value.length <= 4096 &&
    !/\s/.test(value)
  );
}

export function authenticate(header, token) {
  if (
    typeof header !== "string" ||
    header.length > 4103 ||
    !header.startsWith("Bearer ") ||
    !validToken(token)
  ) {
    return false;
  }

  return timingSafeEqual(digest(header.slice(7)), digest(token));
}

export function readConfig(env = process.env) {
  const token = env.RELAY_BOT_GATEWAY_TOKEN;
  const botToken = env.RELAY_BOT_TELEGRAM_TOKEN;
  const spool = env.RELAY_BOT_SPOOL;
  const port = Number(env.RELAY_BOT_GATEWAY_PORT || "18083");

  if (!validToken(token)) {
    throw new Error("GATEWAY_TOKEN_INVALID");
  }

  if (
    typeof botToken !== "string" ||
    !/^\d{5,20}:[A-Za-z0-9_-]{20,100}$/.test(botToken)
  ) {
    throw new Error("TELEGRAM_TOKEN_INVALID");
  }

  if (!spool || !isAbsolute(spool)) {
    throw new Error("SPOOL_INVALID");
  }

  if (
    !Number.isInteger(port) ||
    port < 1024 ||
    port > 65535 ||
    port === 18082
  ) {
    throw new Error("PORT_INVALID");
  }

  return {
    token,
    botToken,
    spool,
    port,
    host: "127.0.0.1",
    telegramOrigin: "http://127.0.0.1:18082",
  };
}

export async function storageReady(spool, minimum = MIN_FREE_BYTES) {
  try {
    const info = await stat(spool);

    if (!info.isDirectory()) return false;

    if ((info.mode & 0o077) !== 0) return false;

    if (typeof process.getuid === "function" && info.uid !== process.getuid()) {
      return false;
    }

    await access(spool, constants.R_OK | constants.W_OK | constants.X_OK);

    const fs = await statfs(spool, {
      bigint: true,
    });

    const free = fs.bavail * fs.bsize;

    return free >= BigInt(minimum);
  } catch {
    return false;
  }
}

async function boundedJson(response) {
  const reader = response.body?.getReader();

  if (!reader) throw new Error("EMPTY_RESPONSE");

  const decoder = new TextDecoder();
  let size = 0;
  let text = "";

  try {
    while (true) {
      const chunk = await reader.read();

      if (chunk.done) break;

      size += chunk.value.byteLength;

      if (size > 16384) {
        throw new Error("RESPONSE_TOO_LARGE");
      }

      text += decoder.decode(chunk.value, {
        stream: true,
      });
    }

    text += decoder.decode();

    return JSON.parse(text);
  } finally {
    try {
      await reader.cancel();
    } catch {
      // Transport already closed.
    }

    reader.releaseLock();
  }
}

export async function telegramReady(config, transport = fetch) {
  try {
    const signal = AbortSignal.timeout(2500);

    const response = await transport(
      `${config.telegramOrigin}/bot${config.botToken}/getMe`,
      {
        method: "POST",
        redirect: "manual",
        signal,
      },
    );

    if (response.status !== 200) {
      await response.body?.cancel();
      return false;
    }

    const body = await boundedJson(response);

    signal.throwIfAborted();

    const expectedId = config.botToken.split(":")[0];

    return (
      body?.ok === true &&
      body?.result?.is_bot === true &&
      String(body.result.id) === expectedId
    );
  } catch {
    return false;
  }
}

function json(response, status, payload) {
  const body = JSON.stringify(payload);

  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    connection: "close",
  });

  response.end(body);
}

export function createGateway(config, dependencies = {}) {
  const checkStorage = dependencies.storageReady || storageReady;

  const checkTelegram = dependencies.telegramReady || telegramReady;

  let cached = null;
  let checking = null;

  async function readiness() {
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }

    if (!checking) {
      checking = Promise.all([
        checkStorage(config.spool),
        checkTelegram(config),
      ])
        .then(([storage, telegram]) => {
          const value = {
            ok: storage === true && telegram === true,
            protocol: PROTOCOL,
            storageReady: storage === true,
            telegramReady: telegram === true,
          };

          cached = {
            value,
            expiresAt: Date.now() + 5000,
          };

          return value;
        })
        .finally(() => {
          checking = null;
        });
    }

    return checking;
  }

  const server = createServer(
    {
      maxHeaderSize: 8192,
      requestTimeout: 310000,
      headersTimeout: 5000,
    },
    async (request, response) => {
      try {
        if (!authenticate(request.headers.authorization, config.token)) {
          json(response, 401, {
            ok: false,
            error: "UNAUTHORIZED",
          });
          return;
        }

        if (
          dependencies.handleJob &&
          (await dependencies.handleJob(request, response, json))
        ) {
          return;
        }

        if (request.url !== "/v1/health") {
          json(response, 404, {
            ok: false,
            error: "NOT_FOUND",
          });
          return;
        }

        if (request.method !== "GET") {
          json(response, 405, {
            ok: false,
            error: "METHOD_NOT_ALLOWED",
          });
          return;
        }

        if (
          request.headers["transfer-encoding"] ||
          Number(request.headers["content-length"] || 0) !== 0
        ) {
          json(response, 400, {
            ok: false,
            error: "BODY_NOT_ALLOWED",
          });
          return;
        }

        const health = await readiness();

        json(response, health.ok ? 200 : 503, health);
      } catch {
        if (!response.headersSent) {
          json(response, 503, {
            ok: false,
            error: "UNAVAILABLE",
          });
        } else {
          response.destroy();
        }
      }
    },
  );

  server.maxConnections = 32;
  server.maxRequestsPerSocket = 1;
  server.keepAliveTimeout = 1000;
  server.setTimeout(10000, (socket) => {
    socket.destroy();
  });

  return server;
}
