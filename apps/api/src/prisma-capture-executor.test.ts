import { describe, expect, it, vi } from "vitest";

import { createOwnedCaptureExecutor } from "./prisma-capture-executor.ts";

import type { DomainRequest } from "./prisma-domain-transport.ts";

const sessionId = "12345678-1234-4234-8234-123456789012";

const source = {
  account_id: "100",
  source_id: "likes",
};

const owned = {
  id: sessionId,
  state: "idle",
  mode: "automation",
  ownership: "automation",
  busy: false,
  closing: false,
};

function fixture(result: unknown = { code: "OK" }) {
  const request = vi.fn<DomainRequest>(async (operation) => {
    switch (operation) {
      case "session.create":
      case "session.status":
        return owned;

      case "mosaico.capture.run":
        return result;

      case "session.close":
        return { closed: true };

      default:
        throw new Error("UNEXPECTED_OPERATION");
    }
  });

  const executor = createOwnedCaptureExecutor(request);

  return { request, executor };
}

describe("owned Prisma capture executor · 1", () => {
  it("creates, verifies, captures and closes", async () => {
    const f = fixture();

    expect(await f.executor.execute(source)).toEqual({ code: "OK" });

    expect(f.request.mock.calls.map((call) => call[0])).toEqual([
      "session.create",
      "session.status",
      "mosaico.capture.run",
      "session.close",
    ]);
  });

  it("uses the exact capture contract", async () => {
    const f = fixture();

    await f.executor.execute(source);

    expect(f.request.mock.calls[2]).toEqual([
      "mosaico.capture.run",
      {
        sessionId,
        accountId: "100",
        sourceId: "likes",
      },
      undefined,
    ]);
  });

  it("rejects invalid sources before creation", async () => {
    const f = fixture();

    expect(
      await f.executor.execute({
        account_id: "invalid",
        source_id: "likes",
      }),
    ).toEqual({ code: "INVALID_SOURCE" });

    expect(f.request).not.toHaveBeenCalled();
  });

  it("rejects cancellation before creation", async () => {
    const f = fixture();
    const controller = new AbortController();

    controller.abort();

    expect(await f.executor.execute(source, controller.signal)).toEqual({
      code: "ABORTED",
    });

    expect(f.request).not.toHaveBeenCalled();
  });

  it("closes after cancellation during creation", async () => {
    const f = fixture();
    const controller = new AbortController();

    f.request.mockImplementationOnce(async () => {
      controller.abort();
      return owned;
    });

    expect(await f.executor.execute(source, controller.signal)).toEqual({
      code: "ABORTED",
    });

    expect(f.request.mock.calls.map((call) => call[0])).toEqual([
      "session.create",
      "session.close",
    ]);
  });
});

describe("owned Prisma capture executor · 2", () => {
  it("closes after cancellation during status", async () => {
    const f = fixture();
    const controller = new AbortController();

    f.request.mockResolvedValueOnce(owned).mockImplementationOnce(async () => {
      controller.abort();
      return owned;
    });

    expect(await f.executor.execute(source, controller.signal)).toEqual({
      code: "ABORTED",
    });

    expect(f.request.mock.calls.map((call) => call[0])).toEqual([
      "session.create",
      "session.status",
      "session.close",
    ]);
  });

  it("preserves a rate limit reset", async () => {
    const f = fixture({
      code: "RATE_LIMITED",
      until: 1_800_000,
    });

    expect(await f.executor.execute(source)).toEqual({
      code: "RATE_LIMITED",
      until: 1_800_000,
    });
  });

  it("closes after an account mismatch", async () => {
    const f = fixture({
      code: "ACCOUNT_MISMATCH",
    });

    expect(await f.executor.execute(source)).toEqual({
      code: "ACCOUNT_MISMATCH",
    });

    expect(f.request.mock.calls.at(-1)?.[0]).toBe("session.close");
  });

  it("does not capture an unverified session", async () => {
    const f = fixture();

    f.request.mockResolvedValueOnce({
      ...owned,
      mode: "manual",
    });

    expect(await f.executor.execute(source)).toEqual({
      code: "TRANSPORT_UNAVAILABLE",
    });

    expect(f.request.mock.calls.map((call) => call[0])).toEqual([
      "session.create",
      "session.close",
    ]);
  });
});

describe("owned Prisma capture executor · 3", () => {
  it("rejects changed session identity", async () => {
    const f = fixture();

    f.request.mockResolvedValueOnce(owned).mockResolvedValueOnce({
      ...owned,
      id: "87654321-4321-4321-8321-210987654321",
    });

    expect(await f.executor.execute(source)).toEqual({
      code: "TRANSPORT_UNAVAILABLE",
    });

    expect(f.request.mock.calls.at(-1)).toEqual([
      "session.close",
      { sessionId },
    ]);
  });

  it("treats interrupted capture as uncertain", async () => {
    const f = fixture();

    f.request
      .mockResolvedValueOnce(owned)
      .mockResolvedValueOnce(owned)
      .mockRejectedValueOnce(new Error("connection lost"));

    expect(await f.executor.execute(source)).toEqual({
      code: "PERSISTENCE_UNCERTAIN",
    });

    expect(f.request.mock.calls.at(-1)?.[0]).toBe("session.close");
  });

  it("cleans up independently of cancellation", async () => {
    const f = fixture();
    const controller = new AbortController();

    f.request
      .mockResolvedValueOnce(owned)
      .mockResolvedValueOnce(owned)
      .mockImplementationOnce(async () => {
        controller.abort();
        throw new Error("cancelled");
      });

    expect(await f.executor.execute(source, controller.signal)).toEqual({
      code: "PERSISTENCE_UNCERTAIN",
    });

    expect(f.request.mock.calls.at(-1)).toEqual([
      "session.close",
      { sessionId },
    ]);
  });

  it("quarantines an uncertain creation", async () => {
    const f = fixture();

    f.request.mockRejectedValueOnce(new Error("creation timeout"));

    expect(await f.executor.execute(source)).toEqual({
      code: "SESSION_CLEANUP_UNCERTAIN",
    });

    expect(f.executor.status().quarantined).toBe(true);

    await f.executor.execute(source);

    expect(f.request).toHaveBeenCalledTimes(1);
  });
});

describe("owned Prisma capture executor · 4", () => {
  it("quarantines a failed close", async () => {
    const f = fixture();

    f.request
      .mockResolvedValueOnce(owned)
      .mockResolvedValueOnce(owned)
      .mockResolvedValueOnce({ code: "OK" })
      .mockRejectedValueOnce(new Error("close timeout"));

    expect(await f.executor.execute(source)).toEqual({
      code: "SESSION_CLEANUP_UNCERTAIN",
    });

    expect(f.executor.status()).toEqual({
      running: false,
      quarantined: true,
    });
  });

  it("rejects an unconfirmed close", async () => {
    const f = fixture();

    f.request
      .mockResolvedValueOnce(owned)
      .mockResolvedValueOnce(owned)
      .mockResolvedValueOnce({ code: "OK" })
      .mockResolvedValueOnce({ closed: false });

    expect(await f.executor.execute(source)).toEqual({
      code: "SESSION_CLEANUP_UNCERTAIN",
    });
  });

  it("serializes direct executor calls", async () => {
    const f = fixture();

    const first = f.executor.execute(source);

    expect(await f.executor.execute(source)).toEqual({ code: "CAPTURE_BUSY" });

    await first;

    expect(f.request).toHaveBeenCalledTimes(4);
  });

  it("sanitizes unknown capture results", async () => {
    const f = fixture({
      code: "private detail",
    });

    expect(await f.executor.execute(source)).toEqual({
      code: "PERSISTENCE_UNCERTAIN",
    });
  });

  it("does not leak additional provider fields", async () => {
    const f = fixture({
      code: "OK",
      privateData: "private detail",
      until: 1000,
    });

    expect(await f.executor.execute(source)).toEqual({ code: "OK" });
  });
});
