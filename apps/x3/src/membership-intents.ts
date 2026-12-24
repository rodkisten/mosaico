export type MembershipIntent = {
  id: string;
  account: string;
  handle: string;
  selected: boolean;
};

export function enqueueMembershipIntent(
  pending: readonly MembershipIntent[],
  intent: MembershipIntent,
): MembershipIntent[] {
  if (
    !/^\d+$/.test(intent.id) ||
    !/^\d+$/.test(intent.account) ||
    !/^[a-z0-9_]{1,15}$/i.test(intent.handle)
  ) {
    return [...pending];
  }

  if (pending.some((row) => row.id === intent.id)) {
    return [...pending];
  }

  return [...pending, intent];
}

export function optimisticMembership(
  confirmed: readonly string[],
  pending: readonly MembershipIntent[],
  id: string,
): boolean {
  const intent = pending.find((row) => row.id === id);

  return intent?.selected ?? confirmed.includes(id);
}

export function settleMembershipIntent(
  pending: readonly MembershipIntent[],
  intent: MembershipIntent,
): MembershipIntent[] {
  return pending.filter((row) => row !== intent);
}

export function belongsToSession(
  intent: MembershipIntent,
  account: string,
  handle: string,
): boolean {
  return (
    intent.account === account &&
    intent.handle.toLowerCase() === handle.toLowerCase()
  );
}
