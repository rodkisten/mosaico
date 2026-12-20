import {
  type MembershipScope,
  type MutationGuard,
  PrismaListProvider,
  type PrismaListAction,
  type PrismaListTransport,
} from "./prisma-list-provider.ts";
import {
  PrismaQueueClient,
  type QueueClaim,
  parseOperationPayload,
} from "./prisma-operation-client.ts";
import { PrismaRateLimitError } from "./prisma-rate-limit.ts";

class LeaseGuard implements MutationGuard {
  private lost = false;
  private deadline = 0;
  private inflight: Promise<void> | undefined;
  private timer: ReturnType<typeof setInterval> | undefined;
  claim: QueueClaim | undefined;

  constructor(
    private readonly queue: PrismaQueueClient,
    private readonly rateLimit: (action: PrismaListAction) => Promise<void>,
  ) {}

  start(claim: QueueClaim) {
    this.claim = claim;
    this.deadline = claim.lease_until - 5000;
    this.timer = setInterval(() => {
      void this.assertLease().catch(() => {});
    }, 30000);
  }

  assertRateLimit(action: PrismaListAction) {
    return this.rateLimit(action);
  }

  async assertLease() {
    if (this.lost || !this.claim || Date.now() >= this.deadline) {
      this.lost = true;
      throw new Error("LEASE_LOST");
    }
    this.inflight ??= this.renew(this.claim).finally(() => {
      this.inflight = undefined;
    });
    await this.inflight;
  }

  async assertDispatch(scope: MembershipScope, desired: boolean) {
    if (!this.claim || !desired || scope.accountId !== this.claim.account_id) {
      throw new Error("DISPATCH_NOT_AUTHORIZED");
    }
    await this.queue.authorizeMember(this.claim, scope.listId, scope.userId);
    if (this.lost || Date.now() >= this.deadline) {
      throw new Error("LEASE_LOST");
    }
  }

  private async renew(claim: QueueClaim) {
    try {
      const expires = await this.queue.heartbeat(claim);
      if (Date.now() >= this.deadline || expires <= Date.now() + 5000) {
        throw new Error("LEASE_LOST");
      }
      this.deadline = expires - 5000;
    } catch {
      this.lost = true;
      throw new Error("LEASE_LOST");
    }
  }

  async stop() {
    clearInterval(this.timer);
    await this.inflight?.catch(() => {});
  }
}

export class PrismaOperationExecutor {
  constructor(
    private readonly queue: PrismaQueueClient,
    private readonly transport: PrismaListTransport,
    private readonly rateLimit: (action: PrismaListAction) => Promise<void>,
  ) {}

  async runNext(operationId?: string) {
    const account = await this.transport.accountId();
    if (!/^\d{1,30}$/.test(account)) throw new Error("PROVIDER_UNAVAILABLE");
    const operation = await this.queue.next(account, Date.now(), operationId);
    if (!operation) return { status: "idle" } as const;
    const payload = parseOperationPayload(operation);
    const guard = new LeaseGuard(this.queue, this.rateLimit);
    const provider = new PrismaListProvider(this.transport, guard, account);

    // Verify both lists before claiming; failed readiness consumes no attempt.
    await provider.assertOwnership(payload.sourceListId, payload.userIds[0]);
    await provider.assertOwnership(payload.targetListId, payload.userIds[0]);
    const claim = await this.queue.claim(operation.id, account);
    guard.start(claim);
    try {
      if (claim.payload !== operation.payload) {
        throw new Error("PAYLOAD_CHANGED");
      }
      const scoped = this.transport.withLease?.({
        operationId: claim.id,
        leaseToken: claim.lease_token,
        accountId: claim.account_id,
      });
      await this.process(
        claim,
        scoped ? new PrismaListProvider(scoped, guard, account) : provider,
        guard,
        payload,
      );
      await guard.assertLease();
      await guard.stop();
      await this.queue.result(claim, { status: "complete" });
      return { status: "complete", id: claim.id } as const;
    } catch (error) {
      await guard.stop();
      const deferred = await this.defer(claim, error);
      return {
        status: deferred ? "deferred" : "lease-lost",
        id: claim.id,
      } as const;
    }
  }

  private async process(
    claim: QueueClaim,
    provider: PrismaListProvider,
    guard: LeaseGuard,
    payload: ReturnType<typeof parseOperationPayload>,
  ) {
    await guard.assertLease();
    const confirmed = new Set(
      (await this.queue.members(claim))
        .filter((member) => member.status === "complete")
        .map((member) => member.user_id),
    );
    for (const userId of payload.userIds) {
      if (confirmed.has(userId)) continue;
      if (!(await provider.isMember(payload.sourceListId, userId))) {
        throw new Error("SOURCE_MEMBERSHIP_UNCONFIRMED");
      }
      await provider.setMembership(payload.targetListId, userId, true);
      await guard.assertLease();
      await this.queue.checkpoint(claim, userId);
    }
  }

  private async defer(claim: QueueClaim, error: unknown) {
    // No raw upstream response, account data, or credentials in diagnostics.
    const cooldown =
      error instanceof PrismaRateLimitError && error.until > Date.now()
        ? { action: error.action, until: error.until }
        : undefined;
    try {
      await this.queue.result(claim, {
        status: "failed",
        retry: true,
        detail: cooldown ? "X_RATE_LIMIT" : "MEMBERSHIP_NOT_CONFIRMED",
        ...(cooldown ? { cooldown } : {}),
      });
      return true;
    } catch {
      return false;
    }
  }
}
