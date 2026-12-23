import { createConnection } from "node:net";
import { randomUUID } from "node:crypto";
import { Buffer } from "node:buffer";
import { z } from "zod";

import type { DomainRequest } from "./prisma-domain-transport.ts";

const maxFrame = 256 * 1024;

export const CAPTURE_TIMEOUT_MS = 150_000;

export function resolvePrismaTimeout(
  operation: Parameters<DomainRequest>[0],
  timeoutMs = 35_000,
): number {
  if (
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 300_000
  ) {
    throw new Error("INVALID_TIMEOUT");
  }

  return operation === "mosaico.capture.run"
    ? Math.max(timeoutMs, CAPTURE_TIMEOUT_MS)
    : timeoutMs;
}

const reply = z.object({
  version: z.literal(1),
  id: z.string(),
  ok: z.boolean(),
  result: z.unknown().optional(),
});

export function createPrismaUnixRequest(
  path: string,
  timeoutMs = 35_000,
): DomainRequest {
  if (!path.startsWith("/") || path.length > 4096) {
    throw new Error("INVALID_SOCKET_PATH");
  }

  resolvePrismaTimeout("mosaico.list.identity", timeoutMs);

  return (operation, params, signal) =>
    new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new Error("PRISMA_ABORTED"));
        return;
      }

      const id = randomUUID();

      const frame =
        JSON.stringify({
          version: 1,
          id,
          operation,
          params,
        }) + "\n";

      if (Buffer.byteLength(frame) > 32 * 1024) {
        reject(new Error("FRAME_TOO_LARGE"));
        return;
      }

      const socket = createConnection({ path });

      let response = Buffer.alloc(0);
      let finished = false;

      function abort() {
        finish(new Error("PRISMA_ABORTED"));
      }

      function finish(error?: Error, result?: unknown) {
        if (finished) return;

        finished = true;

        clearTimeout(timer);

        signal?.removeEventListener("abort", abort);

        socket.destroy();

        if (error) reject(error);
        else resolve(result);
      }

      const timer = setTimeout(
        () => finish(new Error("PRISMA_TIMEOUT")),
        resolvePrismaTimeout(operation, timeoutMs),
      );

      socket.once("connect", () => {
        if (signal?.aborted) {
          abort();
          return;
        }

        socket.write(frame);
      });

      socket.once("error", () => {
        finish(new Error("PRISMA_UNAVAILABLE"));
      });

      socket.once("close", () => {
        finish(new Error("PRISMA_DISCONNECTED"));
      });

      socket.on("data", (chunk: Buffer) => {
        if (response.length + chunk.length > maxFrame) {
          finish(new Error("FRAME_TOO_LARGE"));
          return;
        }

        response = Buffer.concat([response, chunk]);

        const end = response.indexOf(10);

        if (end < 0) return;

        try {
          const value = reply.parse(JSON.parse(response.toString("utf8")));

          if (end !== response.length - 1 || value.id !== id || !value.ok) {
            throw new Error("PRISMA_PROTOCOL_ERROR");
          }

          finish(undefined, value.result);
        } catch {
          finish(new Error("PRISMA_PROTOCOL_ERROR"));
        }
      });

      signal?.addEventListener("abort", abort, {
        once: true,
      });

      if (signal?.aborted) abort();
    });
}
