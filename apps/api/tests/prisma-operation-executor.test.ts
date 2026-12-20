import { describe, expect, it, vi } from "vitest";
import { PrismaQueueClient } from "../src/prisma-operation-client";
import { PrismaOperationExecutor } from "../src/prisma-operation-executor";
import {
  type MembershipScope,
  PrismaMutationUncertainError,
} from "../src/prisma-list-provider";
import { PrismaRateLimitError, rateLimitUntil } from "../src/prisma-rate-limit";
import { fixture } from "./integration-fixture";

function setup() {
  const f = fixture();
  const target = new Set<string>();
  const transport = {
    accountId: vi.fn(async () => "900"),
    ownerId: vi.fn(async () => "900"),
    hasMember: vi.fn(async (scope: MembershipScope) =>
      scope.listId === "100" ? true : target.has(scope.userId),
    ),
    addMember: vi.fn(
      async (scope: MembershipScope, authorize: () => Promise<void>) => {
        await authorize();
        target.add(scope.userId);
      },
    ),
    removeMember: vi.fn(async () => {}),
  };
  const queue = new PrismaQueueClient(f.request);
  const rateLimit = vi.fn(async () => {});
  const executor = new PrismaOperationExecutor(queue, transport, rateLimit);
  return { ...f, target, transport, executor, queue, rateLimit };
}

describe("Prisma queue executor", () => {
  it("completes verified members using the existing API", async () => {
    const f = setup();
    try {
      await f.operation();
      expect(await f.executor.runNext()).toMatchObject({ status: "complete" });
      expect([...f.target]).toEqual(["300", "400"]);
      expect(f.transport.addMember).toHaveBeenCalledTimes(2);
      expect(await f.executor.runNext()).toEqual({ status: "idle" });
    } finally {
      f.sqlite.close();
    }
  });

  it("executes only an explicitly selected queued operation", async () => {
    const f = setup();
    try {
      const first = (await f.operation()).split("/").at(-1)!;
      const second = (await f.operation()).split("/").at(-1)!;
      expect(await f.executor.runNext(second)).toMatchObject({
        status: "complete",
        id: second,
      });
      expect(
        f.sqlite
          .prepare("SELECT status FROM list_operations WHERE id=?")
          .get(first),
      ).toMatchObject({ status: "pending" });
      expect(f.transport.addMember).toHaveBeenCalledTimes(2);
    } finally {
      f.sqlite.close();
    }
  });

  it("resumes checkpoints without a second mutation", async () => {
    const f = setup();
    try {
      const path = await f.operation();
      const lease = await f.claim(path);
      f.target.add("300");
      expect(
        (
          await f.request(
            path + "/members/300",
            "POST",
            { status: "complete" },
            lease.lease_token,
          )
        ).status,
      ).toBe(200);
      f.sqlite.exec("UPDATE list_operations SET lease_until=0");
      expect(await f.executor.runNext()).toMatchObject({ status: "complete" });
      expect(f.transport.addMember).toHaveBeenCalledTimes(1);
      expect([...f.target]).toEqual(["300", "400"]);
    } finally {
      f.sqlite.close();
    }
  });

  it("reconciles a lost mutation response", async () => {
    const f = setup();
    try {
      await f.operation();
      f.transport.addMember.mockImplementationOnce(async (scope, authorize) => {
        await authorize();
        f.target.add(scope.userId);
        throw new PrismaMutationUncertainError();
      });
      expect(await f.executor.runNext()).toMatchObject({ status: "complete" });
      expect(f.transport.addMember).toHaveBeenCalledTimes(2);
    } finally {
      f.sqlite.close();
    }
  });

  it("persists cooldown without consuming an attempt", async () => {
    const f = setup();
    try {
      await f.operation();
      f.transport.addMember.mockRejectedValueOnce(
        new PrismaRateLimitError("add", Date.now() + 60000),
      );
      expect(await f.executor.runNext()).toMatchObject({ status: "deferred" });
      expect(await f.executor.runNext()).toEqual({ status: "idle" });
      expect(
        f.sqlite.prepare("SELECT attempts,status FROM list_operations").get(),
      ).toMatchObject({ attempts: 0, status: "pending" });
      expect(f.target.size).toBe(0);
    } finally {
      f.sqlite.close();
    }
  });

  it("does not claim an operation owned by another account", async () => {
    const f = setup();
    try {
      await f.operation();
      f.transport.accountId.mockResolvedValue("901");
      expect(await f.executor.runNext()).toEqual({ status: "idle" });
      expect(f.transport.addMember).not.toHaveBeenCalled();
    } finally {
      f.sqlite.close();
    }
  });
});

describe("Prisma rate-limit headers", () => {
  it("honors HTTP 429 Retry-After seconds and reset", () => {
    const now = 1000000;
    const headers = new Headers({
      "Retry-After": "720",
      "x-rate-limit-reset": "2000",
      "x-rate-limit-remaining": "0",
    });
    expect(rateLimitUntil(headers, 429, now)).toBe(2001000);
    const retryOnly = new Headers({ "Retry-After": "720" });
    expect(rateLimitUntil(retryOnly, 429, now)).toBe(1720000);
  });

  it("honors Retry-After dates", () => {
    const now = 1000000;
    const headers = new Headers({
      "Retry-After": new Date(now + 600000).toUTCString(),
    });
    expect(rateLimitUntil(headers, 429, now)).toBe(1600000);
  });

  it("blocks only when remaining reaches zero", () => {
    const headers = new Headers({
      "x-rate-limit-reset": "2000",
      "x-rate-limit-remaining": "0",
    });
    expect(rateLimitUntil(headers, 200, 1000000)).toBe(2001000);
    headers.set("x-rate-limit-remaining", "1");
    expect(rateLimitUntil(headers, 200, 1000000)).toBe(0);
  });
});
