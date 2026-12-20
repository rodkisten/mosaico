export interface PrismaListTransport {
  accountId(): Promise<string>;
  ownerId(listId: string): Promise<string>;
  hasMember(listId: string, userId: string): Promise<boolean>;
  addMember(listId: string, userId: string): Promise<void>;
  removeMember(listId: string, userId: string): Promise<void>;
}

export interface MutationGuard {
  assertLease(): Promise<void>;
  assertRateLimit(): Promise<void>;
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
    await this.assertOwnership(listId);
    await this.guard.assertLease();
    await this.guard.assertRateLimit();
    if ((await this.transport.hasMember(listId, userId)) === desired) {
      return;
    }
    await this.assertOwnership(listId);
    await this.guard.assertRateLimit();
    await this.guard.assertLease();
    if (desired) {
      await this.transport.addMember(listId, userId);
    } else {
      await this.transport.removeMember(listId, userId);
    }
    await this.guard.assertLease();
    await this.guard.assertRateLimit();
    if ((await this.transport.hasMember(listId, userId)) !== desired) {
      throw new Error("MEMBERSHIP_NOT_CONFIRMED");
    }
  }

  private async assertOwnership(listId: string): Promise<void> {
    const account = await this.transport.accountId();
    if (account !== this.expectedAccountId) {
      throw new Error("ACCOUNT_MISMATCH");
    }
    if ((await this.transport.ownerId(listId)) !== account) {
      throw new Error("LIST_NOT_OWNED");
    }
  }
}

function validId(value: string): boolean {
  return /^\d{1,30}$/.test(value);
}
