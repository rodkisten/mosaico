import { describe, expect, it, vi } from "vitest";

import {
  createCaptureScheduler,
  type CaptureOutcome,
  type CaptureSource,
} from "./prisma-capture-scheduler.ts";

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

function fixture(
  pending: CaptureSource[] = [likes],
  outcome: CaptureOutcome = { code: "OK" },
) {
  let time = 1000;

  const discover = vi.fn(async () => pending);

  const execute = vi.fn(async (_source: CaptureSource) => outcome);

  const scheduler = createCaptureScheduler({
    discover,
    execute,
    now: () => time,
  });

  return {
    scheduler,
    discover,
    execute,
    advance(ms: number) {
      time += ms;
    },
  };
}

describe("Prisma capture scheduler · 1", () => {
  it("stays idle without pending sources", async () => {
    const f = fixture([]);

    expect(await f.scheduler.tick()).toEqual({
      code: "IDLE",
      executed: 0,
    });

    expect(f.execute).not.toHaveBeenCalled();
  });

  it("executes one source per tick", async () => {
    const f = fixture([likes, bookmarks]);

    expect(await f.scheduler.tick()).toEqual({
      code: "OK",
      executed: 1,
    });

    expect(f.execute).toHaveBeenCalledTimes(1);
  });

  it("prevents concurrent ticks", async () => {
    const f = fixture();

    const first = f.scheduler.tick();

    expect(await f.scheduler.tick()).toEqual({
      code: "BUSY",
      executed: 0,
    });

    await first;

    expect(f.execute).toHaveBeenCalledTimes(1);
  });

  it("does not immediately repeat a source", async () => {
    const f = fixture();

    await f.scheduler.tick();

    expect((await f.scheduler.tick()).code).toBe("COOLDOWN");

    expect(f.execute).toHaveBeenCalledTimes(1);
  });

  it("resumes after source cooldown", async () => {
    const f = fixture();

    await f.scheduler.tick();

    f.advance(30_000);

    expect((await f.scheduler.tick()).code).toBe("OK");

    expect(f.execute).toHaveBeenCalledTimes(2);
  });

  it("selects another eligible source", async () => {
    const f = fixture([likes, bookmarks]);

    await f.scheduler.tick();
    await f.scheduler.tick();

    expect(f.execute.mock.calls[1]?.[0]).toEqual(bookmarks);
  });
});

describe("Prisma capture scheduler · 2", () => {
  it("rate limit pauses the entire account", async () => {
    const f = fixture([likes, bookmarks], { code: "RATE_LIMITED" });

    await f.scheduler.tick();

    expect((await f.scheduler.tick()).code).toBe("COOLDOWN");

    expect(f.execute).toHaveBeenCalledTimes(1);
  });

  it("isolates account cooldowns", async () => {
    const f = fixture([likes, bookmarks, other], { code: "RATE_LIMITED" });

    await f.scheduler.tick();
    await f.scheduler.tick();

    expect(f.execute.mock.calls[1]?.[0]).toEqual(other);
  });

  it("preserves a later upstream reset", async () => {
    const f = fixture([likes], {
      code: "RATE_LIMITED",
      until: 1_801_000,
    });

    await f.scheduler.tick();

    f.advance(900_000);

    expect((await f.scheduler.tick()).code).toBe("COOLDOWN");

    f.advance(900_000);

    expect((await f.scheduler.tick()).code).toBe("RATE_LIMITED");
  });

  for (const code of [
    "ACCOUNT_MISMATCH",
    "ACCOUNT_UNCONFIRMED",
    "UPSTREAM_BLOCKED",
    "FORBIDDEN",
    "AUTHORIZATION_FAILED",
    "PERSISTENCE_UNCERTAIN",
  ]) {
    it(code + " pauses related sources", async () => {
      const f = fixture([likes, bookmarks], { code });

      await f.scheduler.tick();

      expect((await f.scheduler.tick()).code).toBe("COOLDOWN");

      expect(f.execute).toHaveBeenCalledTimes(1);
    });
  }

  it("rejects malformed discovery", async () => {
    const f = fixture([
      {
        account_id: "invalid",
        source_id: "likes",
      },
    ]);

    expect((await f.scheduler.tick()).code).toBe("INVALID_DISCOVERY");

    expect(f.execute).not.toHaveBeenCalled();
  });
});

describe("Prisma capture scheduler · 3", () => {
  it("rejects duplicate discovery", async () => {
    const f = fixture([likes, likes]);

    expect((await f.scheduler.tick()).code).toBe("INVALID_DISCOVERY");

    expect(f.execute).not.toHaveBeenCalled();
  });

  it("rejects oversized discovery", async () => {
    const f = fixture(
      Array.from({ length: 51 }, (_, index) => ({
        account_id: String(index + 1),
        source_id: "likes",
      })),
    );

    expect((await f.scheduler.tick()).code).toBe("INVALID_DISCOVERY");

    expect(f.execute).not.toHaveBeenCalled();
  });

  it("honors cancellation before discovery", async () => {
    const f = fixture();
    const controller = new AbortController();

    controller.abort();

    expect((await f.scheduler.tick(controller.signal)).code).toBe("ABORTED");

    expect(f.discover).not.toHaveBeenCalled();
  });

  it("honors cancellation after discovery", async () => {
    const f = fixture();
    const controller = new AbortController();

    f.discover.mockImplementationOnce(async () => {
      controller.abort();
      return [likes];
    });

    expect((await f.scheduler.tick(controller.signal)).code).toBe("ABORTED");

    expect(f.execute).not.toHaveBeenCalled();
  });

  it("sanitizes discovery failures", async () => {
    const f = fixture();

    f.discover.mockRejectedValueOnce(new Error("private detail"));

    expect(await f.scheduler.tick()).toEqual({
      code: "DISCOVERY_UNAVAILABLE",
      executed: 0,
    });

    expect(f.scheduler.status().running).toBe(false);
  });

  it("sanitizes execution failures", async () => {
    const f = fixture();

    f.execute.mockRejectedValueOnce(new Error("private detail"));

    expect(await f.scheduler.tick()).toEqual({
      code: "TRANSPORT_UNAVAILABLE",
      executed: 1,
    });
  });
});

describe("Prisma capture scheduler · 4", () => {
  it("does not expose unknown provider codes", async () => {
    const f = fixture([likes], { code: "private detail" });

    expect(await f.scheduler.tick()).toEqual({
      code: "CAPTURE_FAILED",
      executed: 1,
    });
  });

  it("releases scheduler lock after failure", async () => {
    const f = fixture();

    f.discover.mockRejectedValueOnce(new Error("unavailable"));

    await f.scheduler.tick();

    expect((await f.scheduler.tick()).code).toBe("OK");
  });
});
