import { describe, expect, it, vi } from "vitest";
import { PrismaDomainTransport } from "../src/prisma-domain-transport";
import { PrismaMutationUncertainError } from "../src/prisma-list-provider";
import { PrismaRateLimitError } from "../src/prisma-rate-limit";

const session = "7c6a48cf-6e65-443b-9350-be5f7a8545a1";
const scope = { accountId: "100", listId: "200", userId: "300" };
const lease = {
  accountId: scope.accountId,
  operationId: "7c6a48cf-6e65-443b-9350-be5f7a8545a2",
  leaseToken: "7c6a48cf-6e65-443b-9350-be5f7a8545a3",
};

describe("Prisma private domain transport", () => {
  it("binds mutation to the exact operation lease and member", async () => {
    const request = vi.fn(async () => ({ code: "ACKNOWLEDGED" }));
    const authorize = vi.fn(async () => {});
    const transport = new PrismaDomainTransport(request, session);
    await expect(transport.addMember(scope, authorize)).rejects.toThrow(
      "LEASE_LOST",
    );
    await transport.withLease(lease).addMember(scope, authorize);
    expect(authorize).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledWith("mosaico.list.add", {
      ...scope,
      sessionId: session,
      operationId: lease.operationId,
      leaseToken: lease.leaseToken,
    });
  });

  it("rejects a foreign list and never treats false as confirmed membership", async () => {
    const request = vi.fn(async () => ({
      code: "OK",
      owned: false,
      member: false,
    }));
    const transport = new PrismaDomainTransport(request, session);
    await expect(transport.hasMember(scope)).rejects.toThrow("LIST_NOT_OWNED");
    await expect(
      transport.ownerId(scope.listId, scope.accountId, scope.userId),
    ).resolves.toBe("");
  });

  it("propagates rate limits and treats transport failure as uncertain", async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce({
        code: "RATE_LIMITED",
        until: Date.now() + 10000,
      })
      .mockRejectedValueOnce(new Error("disconnected"));
    const transport = new PrismaDomainTransport(request, session, lease);
    const authorize = async () => {};
    await expect(transport.addMember(scope, authorize)).rejects.toBeInstanceOf(
      PrismaRateLimitError,
    );
    await expect(transport.addMember(scope, authorize)).rejects.toBeInstanceOf(
      PrismaMutationUncertainError,
    );
  });
});
