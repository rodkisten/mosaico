import { accountId, updateCachedValue } from "./list-cache";

import {
  acquireMembershipLease,
  ownsMembershipLease,
  releaseMembershipLease,
  type MembershipLease,
} from "./membership-lease";

const key = "membership-worker-lease:v1";

export async function claimMembershipLease(
  account: string,
  owner: string,
): Promise<boolean> {
  if (!account || account !== accountId()) return false;

  const lease = await updateCachedValue<MembershipLease | null>(
    key,
    null,
    (current) => acquireMembershipLease(current, owner, Date.now()),
    account,
  );

  return (
    account === accountId() && ownsMembershipLease(lease, owner, Date.now())
  );
}

export async function relinquishMembershipLease(
  account: string,
  owner: string,
): Promise<void> {
  if (!account || account !== accountId()) return;

  await updateCachedValue<MembershipLease | null>(
    key,
    null,
    (current) => releaseMembershipLease(current, owner),
    account,
  );
}
