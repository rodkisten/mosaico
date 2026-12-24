export type MembershipSession<T> = {
  account: string;
  handle: string;
  userId: string;
  confirmedAt: number;
  lists: T[];
  memberships: T[];
};

export const MEMBERSHIP_SESSION_TTL = 30_000;

export function usableMembershipSession<T>(
  session: MembershipSession<T> | null,
  account: string,
  handle: string,
  now = Date.now(),
): session is MembershipSession<T> {
  return (
    session !== null &&
    /^\d+$/.test(account) &&
    /^\d+$/.test(session.userId) &&
    session.account === account &&
    session.handle.toLowerCase() === handle.toLowerCase() &&
    now >= session.confirmedAt &&
    now - session.confirmedAt < MEMBERSHIP_SESSION_TTL
  );
}

export function reconcileMembership<T extends { id: string }>(
  memberships: readonly T[],
  destination: T,
  selected: boolean,
): T[] {
  const next = memberships.filter((row) => row.id !== destination.id);

  return selected ? [...next, destination] : next;
}
