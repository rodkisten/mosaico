import { afterEach, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPrismaUnixRequest } from "../src/prisma-unix-client";

let server: Server | undefined;
let directory: string | undefined;
afterEach(async () => {
  if (server)
    await new Promise<void>((resolve) => server?.close(() => resolve()));
  if (directory) await rm(directory, { recursive: true, force: true });
  server = undefined;
  directory = undefined;
});

async function socketWithReply(wrongId = false) {
  directory = await mkdtemp(join(tmpdir(), "mosaico-prisma-"));
  const path = join(directory, "session.sock");
  server = createServer((socket) => {
    socket.once("data", (chunk) => {
      const request = JSON.parse(chunk.toString());
      const message = JSON.stringify({
        version: 1,
        id: wrongId ? "wrong" : request.id,
        ok: true,
        result: { code: "OK", accountId: "123" },
      });
      socket.write(message.slice(0, 20));
      socket.end(message.slice(20) + "\n");
    });
  });
  await new Promise<void>((resolve) => server?.listen(path, resolve));
  return path;
}

describe("Prisma Unix transport", () => {
  it("accepts exactly one matching framed response", async () => {
    const request = createPrismaUnixRequest(await socketWithReply());
    await expect(request("mosaico.list.identity", {})).resolves.toEqual({
      code: "OK",
      accountId: "123",
    });
  });
  it("rejects a reply with the wrong request id", async () => {
    const request = createPrismaUnixRequest(await socketWithReply(true));
    await expect(request("mosaico.list.identity", {})).rejects.toThrow(
      "PRISMA_PROTOCOL_ERROR",
    );
  });
});
