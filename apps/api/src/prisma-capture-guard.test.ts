import { mkdtemp, readFile, writeFile, chmod, rm } from "node:fs/promises";

import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { createPersistentCaptureGuard } from "./prisma-capture-guard.ts";

import type { CaptureOutcome } from "./prisma-capture-scheduler.ts";

const likes = {
  account_id: "100",
  source_id: "likes",
};

const bookmarks = {
  account_id: "100",
  source_id: "bookmarks",
};

const other = {
  account_id: "200",
  source_id: "likes",
};

const directories: string[] = [];

afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((directory) =>
      rm(directory, {
        recursive: true,
        force: true,
      }),
    ),
  );
});

async function fixture(outcome: CaptureOutcome = { code: "OK" }) {
  const directory = await mkdtemp(join(tmpdir(), "prisma-guard-"));

  directories.push(directory);

  let time = 1000;

  const execute = vi.fn(async () => outcome);

  const dependencies = {
    directory,
    execute,
    now: () => time,
  };

  const guard = await createPersistentCaptureGuard(dependencies);

  return {
    directory,
    execute,
    guard,

    path: join(directory, "capture-state.json"),

    restart() {
      return createPersistentCaptureGuard(dependencies);
    },

    advance(ms: number) {
      time += ms;
    },
  };
}

describe("persistent Prisma capture guard · 1", () => {
  it("starts without cooldowns", async () => {
    const f = await fixture();

    expect(f.guard.status()).toEqual({
      running: false,
      quarantined: false,
      interrupted: false,
      coolingAccounts: 0,
    });
  });

  it("records intent before remote execution", async () => {
    const f = await fixture();

    f.execute.mockImplementationOnce(async () => {
      const state = JSON.parse(await readFile(f.path, "utf8"));

      expect(state.active.source).toEqual(likes);
      expect(state.active.startedAt).toBe(1000);

      return { code: "OK" };
    });

    expect(await f.guard.execute(likes)).toEqual({ code: "OK" });

    const state = JSON.parse(await readFile(f.path, "utf8"));

    expect(state.active).toBeNull();
  });

  it("persists account cooldown across restart", async () => {
    const f = await fixture({
      code: "RATE_LIMITED",
    });

    await f.guard.execute(likes);

    const restarted = await f.restart();

    expect(restarted.filter([likes, bookmarks, other])).toEqual([other]);

    expect(restarted.status().coolingAccounts).toBe(1);
  });

  it("preserves a later upstream reset", async () => {
    const f = await fixture({
      code: "RATE_LIMITED",
      until: 1_801_000,
    });

    await f.guard.execute(likes);

    f.advance(900_000);

    const restarted = await f.restart();

    expect(restarted.filter([likes])).toEqual([]);

    f.advance(900_000);

    expect(restarted.filter([likes])).toEqual([likes]);
  });
});

describe("persistent Prisma capture guard · 2", () => {
  it("does not execute a cooling account", async () => {
    const f = await fixture({
      code: "RATE_LIMITED",
    });

    await f.guard.execute(likes);

    const restarted = await f.restart();

    expect(await restarted.execute(bookmarks)).toEqual({ code: "NOT_DUE" });

    expect(f.execute).toHaveBeenCalledTimes(1);
  });

  it("allows an unrelated account", async () => {
    const f = await fixture({
      code: "RATE_LIMITED",
    });

    await f.guard.execute(likes);

    expect(f.guard.filter([likes, other])).toEqual([other]);
  });

  it("persists cleanup quarantine", async () => {
    const f = await fixture({
      code: "SESSION_CLEANUP_UNCERTAIN",
    });

    await f.guard.execute(likes);

    const restarted = await f.restart();

    expect(restarted.status().quarantined).toBe(true);

    expect(restarted.filter([other])).toEqual([]);

    expect(await restarted.execute(other)).toEqual({
      code: "SESSION_CLEANUP_UNCERTAIN",
    });

    expect(f.execute).toHaveBeenCalledTimes(1);
  });

  it("detects interrupted execution on startup", async () => {
    const f = await fixture();

    await writeFile(
      f.path,
      JSON.stringify({
        version: 1,
        active: {
          id: "12345678-1234-4234-8234-123456789012",
          source: likes,
          startedAt: 1000,
        },
        quarantined: false,
        accounts: {},
      }),
      { mode: 0o600 },
    );

    const restarted = await f.restart();

    expect(restarted.status()).toEqual({
      running: false,
      quarantined: true,
      interrupted: true,
      coolingAccounts: 0,
    });

    expect(f.execute).not.toHaveBeenCalled();
  });
});

describe("persistent Prisma capture guard · 3", () => {
  it("quarantines unexpected execution errors", async () => {
    const f = await fixture();

    f.execute.mockRejectedValueOnce(new Error("private detail"));

    expect(await f.guard.execute(likes)).toEqual({
      code: "SESSION_CLEANUP_UNCERTAIN",
    });

    expect((await f.restart()).status().quarantined).toBe(true);
  });

  it("fails closed on corrupted state", async () => {
    const f = await fixture();

    await writeFile(f.path, "invalid JSON", { mode: 0o600 });

    await expect(f.restart()).rejects.toThrow();
  });

  it("rejects unsafe state permissions", async () => {
    const f = await fixture();

    await f.guard.execute(likes);

    await chmod(f.path, 0o644);

    await expect(f.restart()).rejects.toThrow("UNSAFE_STATE_FILE");
  });

  it("rejects unsafe directory permissions", async () => {
    const f = await fixture();

    await chmod(f.directory, 0o755);

    await expect(f.restart()).rejects.toThrow("UNSAFE_STATE_DIRECTORY");
  });

  it("serializes calls within the process", async () => {
    const f = await fixture();

    const first = f.guard.execute(likes);

    expect(await f.guard.execute(other)).toEqual({ code: "CAPTURE_BUSY" });

    await first;

    expect(f.execute).toHaveBeenCalledTimes(1);
  });

  it("honors cancellation before execution", async () => {
    const f = await fixture();
    const controller = new AbortController();

    controller.abort();

    expect(await f.guard.execute(likes, controller.signal)).toEqual({
      code: "ABORTED",
    });

    expect(f.execute).not.toHaveBeenCalled();
  });
});

describe("persistent Prisma capture guard · 4", () => {
  it("does not execute if intent cannot be saved", async () => {
    const f = await fixture();

    await rm(f.directory, {
      recursive: true,
      force: true,
    });

    expect(await f.guard.execute(likes)).toEqual({
      code: "SESSION_CLEANUP_UNCERTAIN",
    });

    expect(f.execute).not.toHaveBeenCalled();
    expect(f.guard.status().quarantined).toBe(true);
  });
});
