import { describe, expect, it, vi } from "vitest";
import {
  type MembershipScope,
  PrismaListProvider,
  PrismaMutationUncertainError,
} from "../src/prisma-list-provider";

function fixture() {
  const state = {
    account: "10",
    owner: "10",
    present: false,
    lease: true,
    limited: false,
  };
  const guard = {
    assertLease: vi.fn(async () => {
      if (!state.lease) throw new Error("LEASE_LOST");
    }),
    assertRateLimit: vi.fn(async () => {
      if (state.limited) throw new Error("RATE_LIMITED");
    }),
  };
  const transport = {
    accountId: vi.fn(async () => state.account),
    ownerId: vi.fn(async () => state.owner),
    hasMember: vi.fn(async () => state.present),
    addMember: vi.fn(
      async (_scope: MembershipScope, authorize: () => Promise<void>) => {
        await authorize();
        state.present = true;
      },
    ),
    removeMember: vi.fn(
      async (_scope: MembershipScope, authorize: () => Promise<void>) => {
        await authorize();
        state.present = false;
      },
    ),
  };
  const provider = new PrismaListProvider(transport, guard, "10");
  return { state, guard, transport, provider };
}

describe("Prisma list provider guards", () => {
  it.each(["", "abc", "1/2", "1".repeat(31)])(
    "rejects invalid IDs (%s) before transport calls",
    async (id) => {
      const f = fixture();
      await expect(f.provider.setMembership(id, "30", true)).rejects.toThrow(
        "INVALID_ID",
      );
      expect(f.transport.accountId).not.toHaveBeenCalled();
    },
  );

  it("rejects a different account", async () => {
    const f = fixture();
    f.state.account = "99";
    await expect(f.provider.setMembership("20", "30", true)).rejects.toThrow(
      "ACCOUNT_MISMATCH",
    );
    expect(f.transport.addMember).not.toHaveBeenCalled();
  });

  it("rejects third-party lists", async () => {
    const f = fixture();
    f.state.owner = "99";
    await expect(f.provider.setMembership("20", "30", true)).rejects.toThrow(
      "LIST_NOT_OWNED",
    );
    expect(f.transport.addMember).not.toHaveBeenCalled();
  });

  it("rejects account changes during ownership resolution", async () => {
    const f = fixture();
    f.transport.ownerId.mockImplementationOnce(async () => {
      f.state.account = "99";
      return "10";
    });
    await expect(f.provider.setMembership("20", "30", true)).rejects.toThrow(
      "ACCOUNT_MISMATCH",
    );
    expect(f.transport.addMember).not.toHaveBeenCalled();
  });

  it("does not accept a read after an account change", async () => {
    const f = fixture();
    f.transport.hasMember.mockImplementationOnce(async () => {
      f.state.account = "99";
      return true;
    });
    await expect(f.provider.setMembership("20", "30", true)).rejects.toThrow(
      "ACCOUNT_MISMATCH",
    );
    expect(f.transport.addMember).not.toHaveBeenCalled();
  });

  it("does not accept a read after lease expiry", async () => {
    const f = fixture();
    f.transport.hasMember.mockImplementationOnce(async () => {
      f.state.lease = false;
      return true;
    });
    await expect(f.provider.setMembership("20", "30", true)).rejects.toThrow(
      "LEASE_LOST",
    );
    expect(f.transport.addMember).not.toHaveBeenCalled();
  });

  it("fences dispatch after lease expiry", async () => {
    const f = fixture();
    f.transport.addMember.mockImplementationOnce(async (_scope, authorize) => {
      f.state.lease = false;
      await authorize();
      f.state.present = true;
    });
    await expect(f.provider.setMembership("20", "30", true)).rejects.toThrow(
      "LEASE_LOST",
    );
    expect(f.state.present).toBe(false);
  });

  it("does not dispatch during a rate limit", async () => {
    const f = fixture();
    f.state.limited = true;
    await expect(f.provider.setMembership("20", "30", true)).rejects.toThrow(
      "RATE_LIMITED",
    );
    expect(f.transport.addMember).not.toHaveBeenCalled();
  });
});

describe("Prisma membership reconciliation", () => {
  it.each([true, false])("skips confirmed membership (%s)", async (desired) => {
    const f = fixture();
    f.state.present = desired;
    await f.provider.setMembership("20", "30", desired);
    expect(f.transport.addMember).not.toHaveBeenCalled();
    expect(f.transport.removeMember).not.toHaveBeenCalled();
  });

  it.each([true, false])("mutates once and confirms (%s)", async (desired) => {
    const f = fixture();
    f.state.present = !desired;
    await f.provider.setMembership("20", "30", desired);
    await f.provider.setMembership("20", "30", desired);
    const mutation = desired
      ? f.transport.addMember
      : f.transport.removeMember;
    expect(mutation).toHaveBeenCalledTimes(1);
    expect(mutation).toHaveBeenCalledWith(
      { accountId: "10", listId: "20", userId: "30" },
      expect.any(Function),
    );
  });

  it("does not dispatch if the initial read times out", async () => {
    const f = fixture();
    f.transport.hasMember.mockRejectedValueOnce(new Error("TIMEOUT"));
    await expect(f.provider.setMembership("20", "30", true)).rejects.toThrow(
      "TIMEOUT",
    );
    expect(f.transport.addMember).not.toHaveBeenCalled();
  });

  it("confirms a mutation even when its response is lost", async () => {
    const f = fixture();
    f.transport.addMember.mockImplementationOnce(async (_scope, authorize) => {
      await authorize();
      f.state.present = true;
      throw new PrismaMutationUncertainError();
    });
    await f.provider.setMembership("20", "30", true);
    expect(f.transport.addMember).toHaveBeenCalledTimes(1);
    expect(f.transport.hasMember).toHaveBeenCalledTimes(2);
  });

  it("does not retry an unresolved mutation", async () => {
    const f = fixture();
    f.transport.addMember.mockRejectedValueOnce(
      new PrismaMutationUncertainError(),
    );
    await expect(f.provider.setMembership("20", "30", true)).rejects.toThrow(
      "MUTATION_UNCERTAIN",
    );
    expect(f.transport.addMember).toHaveBeenCalledTimes(1);
  });

  it("does not report success for an unconfirmed response", async () => {
    const f = fixture();
    f.transport.addMember.mockResolvedValueOnce(undefined);
    await expect(f.provider.setMembership("20", "30", true)).rejects.toThrow(
      "MEMBERSHIP_NOT_CONFIRMED",
    );
  });
});
