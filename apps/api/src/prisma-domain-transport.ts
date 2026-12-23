import { z } from "zod";
import {
  PrismaMutationUncertainError,
  type MembershipScope,
  type PrismaListAction,
  type PrismaListTransport,
} from "./prisma-list-provider.ts";
import { PrismaRateLimitError } from "./prisma-rate-limit.ts";

export type DomainRequest = (
  operation:
    | "mosaico.list.identity"
    | "mosaico.list.inspect"
    | "mosaico.list.add"
    | "mosaico.capture.run"
    | "health"
    | "session.create"
    | "session.status"
    | "session.close",
  params: Record<string, string>,
  signal?: AbortSignal,
) => Promise<unknown>;

type ClaimScope = {
  operationId: string;
  leaseToken: string;
  accountId: string;
};
const numericId = z.string().regex(/^\d{1,30}$/);
const envelope = z.object({
  code: z.string(),
  until: z.number().int().optional(),
});

function checkRate(result: unknown, action: PrismaListAction) {
  const value = envelope.parse(result);
  if (value.code === "RATE_LIMITED" || (value.until ?? 0) > Date.now()) {
    throw new PrismaRateLimitError(
      action,
      Math.max(value.until ?? 0, Date.now() + 1000),
    );
  }
  return value.code;
}

export class PrismaDomainTransport implements PrismaListTransport {
  constructor(
    private readonly request: DomainRequest,
    private readonly sessionId: string,
    private readonly lease?: ClaimScope,
  ) {
    z.uuid().parse(sessionId);
  }

  withLease(lease: ClaimScope) {
    return new PrismaDomainTransport(this.request, this.sessionId, lease);
  }

  async accountId() {
    const value = await this.request("mosaico.list.identity", {
      sessionId: this.sessionId,
    });
    if (checkRate(value, "read") !== "OK")
      throw new Error("PROVIDER_UNAVAILABLE");
    return z.object({ accountId: numericId }).parse(value).accountId;
  }

  async ownerId(listId: string, accountId: string, userId?: string) {
    if (!userId) throw new Error("MEMBERSHIP_SCOPE_REQUIRED");
    return (await this.inspect({ listId, accountId, userId })).owned
      ? accountId
      : "";
  }

  async hasMember(scope: MembershipScope) {
    const state = await this.inspect(scope);
    if (!state.owned) throw new Error("LIST_NOT_OWNED");
    return state.member;
  }

  private async inspect(scope: MembershipScope) {
    const value = await this.request("mosaico.list.inspect", {
      ...scope,
      sessionId: this.sessionId,
    });
    if (checkRate(value, "read") !== "OK")
      throw new Error("MEMBERSHIP_UNCONFIRMED");
    return z.object({ owned: z.boolean(), member: z.boolean() }).parse(value);
  }

  async addMember(scope: MembershipScope, authorize: () => Promise<void>) {
    if (!this.lease || this.lease.accountId !== scope.accountId) {
      throw new Error("LEASE_LOST");
    }
    await authorize();
    try {
      const value = await this.request("mosaico.list.add", {
        ...scope,
        sessionId: this.sessionId,
        operationId: this.lease.operationId,
        leaseToken: this.lease.leaseToken,
      });
      if (checkRate(value, "add") !== "ACKNOWLEDGED") {
        throw new PrismaMutationUncertainError();
      }
    } catch (error) {
      if (error instanceof PrismaRateLimitError) throw error;
      throw new PrismaMutationUncertainError();
    }
  }

  async removeMember(): Promise<void> {
    throw new Error("UNSUPPORTED_LIST_ACTION");
  }
}
