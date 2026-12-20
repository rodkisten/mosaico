export type PrismaListAction = "read" | "add" | "remove";

export interface MembershipScope {
  accountId: string;
  listId: string;
  userId: string;
}

export interface PrismaListTransport {
  accountId(): Promise<string>;
  ownerId(listId: string, accountId: string, userId?: string): Promise<string>;
  withLease?(lease: {
    operationId: string;
    leaseToken: string;
    accountId: string;
  }): PrismaListTransport;
  hasMember(scope: MembershipScope): Promise<boolean>;
  // The transport must bind the request to the expected account and owned
  // list, and revalidate that binding at dispatch. The callback is a lease
  // fence, not a substitute for transport-side identity validation.
  addMember(
    scope: MembershipScope,
    authorizeDispatch: () => Promise<void>,
  ): Promise<void>;
  removeMember(
    scope: MembershipScope,
    authorizeDispatch: () => Promise<void>,
  ): Promise<void>;
}

// Only use for mutations whose dispatch or result cannot be established.
// Definitive rejections (including rate limits) must remain distinguishable.
export class PrismaMutationUncertainError extends Error {
  constructor() {
    super("MUTATION_UNCERTAIN");
  }
}

export interface MutationGuard {
  assertLease(): Promise<void>;
  assertRateLimit(action: PrismaListAction): Promise<void>;
  assertDispatch?(scope: MembershipScope, desired: boolean): Promise<void>;
}

export class PrismaListProvider {
  constructor(
    private readonly transport: PrismaListTransport,
    private readonly guard: MutationGuard,
    private readonly expectedAccountId: string,
  ) {}

  async setMembership(
    listId: string,
    userId: string,
    desired: boolean,
  ): Promise<void> {
    if (![listId, userId, this.expectedAccountId].every(validId)) {
      throw new Error("INVALID_ID");
    }

    const scope = { accountId: this.expectedAccountId, listId, userId };
    if ((await this.readMembership(scope)) === desired) return;

    try {
      await this.dispatch(scope, desired);
    } catch (error) {
      if (!(error instanceof PrismaMutationUncertainError)) throw error;
      // Never dispatch again here. Check first; a later lease can reconcile
      // an unresolved outcome without treating it as a completed member.
      if ((await this.readMembership(scope)) === desired) return;
      throw error;
    }

    if ((await this.readMembership(scope)) !== desired) {
      throw new Error("MEMBERSHIP_NOT_CONFIRMED");
    }
  }

  private async dispatch(scope: MembershipScope, desired: boolean) {
    const authorizeDispatch = async () => {
      await this.guard.assertRateLimit(desired ? "add" : "remove");
      await this.assertOwnership(scope.listId, scope.userId);
      await this.guard.assertLease();
      await this.guard.assertDispatch?.(scope, desired);
    };
    await authorizeDispatch();
    if (desired) {
      await this.transport.addMember(scope, authorizeDispatch);
    } else {
      await this.transport.removeMember(scope, authorizeDispatch);
    }
  }

  async isMember(listId: string, userId: string): Promise<boolean> {
    if (![listId, userId, this.expectedAccountId].every(validId)) {
      throw new Error("INVALID_ID");
    }
    return this.readMembership({
      accountId: this.expectedAccountId,
      listId,
      userId,
    });
  }

  private async readMembership(scope: MembershipScope): Promise<boolean> {
    await this.guard.assertLease();
    await this.assertOwnership(scope.listId, scope.userId);
    await this.guard.assertRateLimit("read");
    await this.guard.assertLease();
    const present = await this.transport.hasMember(scope);
    await this.assertOwnership(scope.listId, scope.userId);
    await this.guard.assertLease();
    return present;
  }

  async assertOwnership(listId: string, userId?: string): Promise<void> {
    if (
      ![listId, this.expectedAccountId].every(validId) ||
      (userId !== undefined && !validId(userId))
    ) {
      throw new Error("INVALID_ID");
    }
    await this.guard.assertRateLimit("read");
    await this.assertAccount();
    const owner = await this.transport.ownerId(
      listId,
      this.expectedAccountId,
      userId,
    );
    await this.assertAccount();
    if (owner !== this.expectedAccountId) {
      throw new Error("LIST_NOT_OWNED");
    }
  }

  private async assertAccount(): Promise<void> {
    if ((await this.transport.accountId()) !== this.expectedAccountId) {
      throw new Error("ACCOUNT_MISMATCH");
    }
  }
}

function validId(value: string): boolean {
  return /^\d{1,30}$/.test(value);
}
