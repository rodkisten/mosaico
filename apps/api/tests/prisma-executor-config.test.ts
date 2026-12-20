import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import { loadPrismaExecutorConfig } from "../src/prisma-executor-config";

describe("Prisma executor environment isolation", () => {
  it("requires explicit mode and never substitutes the production token", async () => {
    const dir = await mkdtemp(join(tmpdir(), "mosaico-config-"));
    try {
      const put = (name: string, value: string) =>
        writeFile(join(dir, name), value, { mode: 0o600 });
      await put("mosaico-api-token", "p".repeat(40));
      await expect(loadPrismaExecutorConfig(dir)).rejects.toThrow(
        "CONFIGURATION_REQUIRED",
      );
      await put("mosaico-environment", "development");
      await expect(loadPrismaExecutorConfig(dir)).rejects.toThrow(
        "CONFIGURATION_REQUIRED",
      );
      await put("mosaico-api-dev-token", "d".repeat(40));
      await expect(loadPrismaExecutorConfig(dir)).resolves.toMatchObject({
        environment: "development",
        origin: "https://dev.mosaico.migos.club",
        token: "d".repeat(40),
      });
      await chmod(join(dir, "mosaico-api-dev-token"), 0o644);
      await expect(loadPrismaExecutorConfig(dir)).rejects.toThrow(
        "CONFIGURATION_REQUIRED",
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
