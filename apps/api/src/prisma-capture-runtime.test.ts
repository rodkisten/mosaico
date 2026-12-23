import { mkdtemp, rm } from "node:fs/promises";

import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { createCaptureRuntime } from "./prisma-capture-runtime.ts";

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
  const directory = await mkdtemp(join(tmpdir(), "prisma-runtime-"));

  directories.push(directory);

  let time = 1000;

  const discover = vi.fn(async () => [likes, bookmarks, other]);

  const execute = vi.fn(async () => outcome);

  const dependencies = {
    directory,
    discover,
    execute,
    now: () => time,
  };

  const runtime = await createCaptureRuntime(dependencies);

  return {
    runtime,
    discover,
    execute,

    restart() {
      return createCaptureRuntime(dependencies);
    },

    advance(ms: number) {
      time += ms;
    },
  };
}

describe("Prisma capture runtime", () => {
  it("composes discovery and execution", async () => {
    const f = await fixture();

    expect(await f.runtime.tick()).toEqual({
      code: "OK",
      executed: 1,
    });

    expect(f.execute).toHaveBeenCalledTimes(1);
  });

  it("does not execute an empty queue", async () => {
    const f = await fixture();

    f.discover.mockResolvedValueOnce([]);

    expect(await f.runtime.tick()).toEqual({
      code: "IDLE",
      executed: 0,
    });

    expect(f.execute).not.toHaveBeenCalled();
  });

  it("serializes concurrent ticks", async () => {
    const f = await fixture();

    const first = f.runtime.tick();

    expect(await f.runtime.tick()).toEqual({
      code: "BUSY",
      executed: 0,
    });

    await first;

    expect(f.execute).toHaveBeenCalledTimes(1);
  });

  it("preserves account cooldown on restart", async () => {
    const f = await fixture({
      code: "RATE_LIMITED",
    });

    await f.runtime.tick();

    const restarted = await f.restart();

    f.execute.mockResolvedValueOnce({
      code: "OK",
    });

    await restarted.tick();

    expect(f.execute).toHaveBeenLastCalledWith(other, undefined);
  });

  it("resumes expired cooldown", async () => {
    const f = await fixture({
      code: "RATE_LIMITED",
    });

    await f.runtime.tick();

    f.advance(900_000);

    const restarted = await f.restart();

    await restarted.tick();

    expect(f.execute).toHaveBeenLastCalledWith(likes, undefined);
  });
});

describe("Prisma capture runtime", () => {
  it("surfaces cleanup uncertainty", async () => {
    const f = await fixture({
      code: "SESSION_CLEANUP_UNCERTAIN",
    });

    expect(await f.runtime.tick()).toEqual({
      code: "SESSION_CLEANUP_UNCERTAIN",
      executed: 1,
    });

    expect(f.runtime.status().guard.quarantined).toBe(true);
  });

  it("blocks discovery after quarantine", async () => {
    const f = await fixture({
      code: "SESSION_CLEANUP_UNCERTAIN",
    });

    await f.runtime.tick();

    expect(await f.runtime.tick()).toEqual({
      code: "SESSION_CLEANUP_UNCERTAIN",
      executed: 0,
    });

    expect(f.discover).toHaveBeenCalledTimes(1);
    expect(f.execute).toHaveBeenCalledTimes(1);
  });

  it("preserves quarantine across restart", async () => {
    const f = await fixture({
      code: "SESSION_CLEANUP_UNCERTAIN",
    });

    await f.runtime.tick();

    const restarted = await f.restart();

    expect(await restarted.tick()).toEqual({
      code: "SESSION_CLEANUP_UNCERTAIN",
      executed: 0,
    });

    expect(f.execute).toHaveBeenCalledTimes(1);
  });

  it("honors cancellation", async () => {
    const f = await fixture();

    const controller = new AbortController();

    controller.abort();

    expect(await f.runtime.tick(controller.signal)).toEqual({
      code: "ABORTED",
      executed: 0,
    });

    expect(f.execute).not.toHaveBeenCalled();
  });

  it("sanitizes discovery failure", async () => {
    const f = await fixture();

    f.discover.mockRejectedValueOnce(new Error("private detail"));

    expect(await f.runtime.tick()).toEqual({
      code: "DISCOVERY_UNAVAILABLE",
      executed: 0,
    });
  });
});
