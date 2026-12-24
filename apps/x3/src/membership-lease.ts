export type MembershipLease = {
  owner: string;
  expiresAt: number;
};

export const MEMBERSHIP_LEASE_MS = 90_000;

export function validMembershipLease(value: unknown): value is MembershipLease {
  if (!value || typeof value !== "object") return false;

  const lease = value as Partial<MembershipLease>;

  return (
    typeof lease.owner === "string" &&
    lease.owner.length > 0 &&
    typeof lease.expiresAt === "number" &&
    Number.isSafeInteger(lease.expiresAt) &&
    lease.expiresAt > 0
  );
}

export function acquireMembershipLease(
  current: MembershipLease | null,
  owner: string,
  now: number,
): MembershipLease | null {
  if (!owner || !Number.isSafeInteger(now) || now < 0) {
    throw Error("Identidade de lease inválida");
  }

  if (
    validMembershipLease(current) &&
    current.expiresAt > now &&
    current.owner !== owner
  ) {
    return current;
  }

  return {
    owner,
    expiresAt: now + MEMBERSHIP_LEASE_MS,
  };
}

export function ownsMembershipLease(
  current: MembershipLease | null,
  owner: string,
  now: number,
): boolean {
  return (
    validMembershipLease(current) &&
    current.owner === owner &&
    current.expiresAt > now
  );
}

export function releaseMembershipLease(
  current: MembershipLease | null,
  owner: string,
): MembershipLease | null {
  return current?.owner === owner ? null : current;
}
