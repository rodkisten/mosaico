import { createServer } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { createPrismaUnixRequest } from "./prisma-unix-client.ts";

describe("Prisma Unix absolute deadline", () => {
  it("rejects cancellation before connecting", async () => {
    const controller = new AbortController();

    controller.abort();

    const request = createPrismaUnixRequest("/tmp/prisma-nonexistent.sock");

    await expect(
      request("session.create", {}, controller.signal),
    ).rejects.toThrow("PRISMA_ABORTED");
  });

  it("times out despite incoming socket activity", async () => {
    const directory = await mkdtemp(join(tmpdir(), "prisma-deadline-"));

    const path = join(directory, "socket");

    const server = createServer((socket) => {
      const interval = setInterval(() => {
        socket.write(" ");
      }, 10);

      socket.on("error", () => {});

      socket.once("close", () => {
        clearInterval(interval);
      });
    });

    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(path, resolve);
      });

      const request = createPrismaUnixRequest(path, 100);

      await expect(request("session.create", {})).rejects.toThrow(
        "PRISMA_TIMEOUT",
      );
    } finally {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });

      await rm(directory, {
        recursive: true,
        force: true,
      });
    }
  });

  it("cancels an in-flight request", async () => {
    const directory = await mkdtemp(join(tmpdir(), "prisma-abort-"));

    const path = join(directory, "socket");
    const controller = new AbortController();

    const server = createServer((socket) => {
      socket.once("data", () => {
        controller.abort();
      });
    });

    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(path, resolve);
      });

      const request = createPrismaUnixRequest(path, 5000);

      await expect(
        request(
          "session.status",
          {
            sessionId: "12345678-1234-4234-8234-123456789012",
          },
          controller.signal,
        ),
      ).rejects.toThrow("PRISMA_ABORTED");
    } finally {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });

      await rm(directory, {
        recursive: true,
        force: true,
      });
    }
  });
});
