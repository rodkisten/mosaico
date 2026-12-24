import { accountId, read, updateCachedValue } from "./list-cache";

import {
  acknowledgeMembershipOperation,
  deferMembershipOperation,
  enqueueMembershipOperation,
  normalizeMembershipOutbox,
  type MembershipOperation,
} from "./membership-outbox";

const key = "membership-outbox:v1";

function assertAccount(account: string) {
  if (!/^\d+$/.test(account) || account !== accountId()) {
    throw Error("Conta indisponível ou alterada");
  }
}

export async function readMembershipOutbox(
  account: string,
): Promise<MembershipOperation[]> {
  assertAccount(account);

  const value = await read<unknown>(key, [], account);

  assertAccount(account);

  return normalizeMembershipOutbox(value, account);
}

async function mutate(
  account: string,
  update: (rows: MembershipOperation[]) => MembershipOperation[],
) {
  assertAccount(account);

  const rows = await updateCachedValue<MembershipOperation[]>(
    key,
    [],
    (value) => update(normalizeMembershipOutbox(value, account)),
    account,
  );

  if (account === accountId()) {
    document.dispatchEvent(new Event("x3:membership-outbox-changed"));
  }

  return rows;
}

export async function persistMembershipOperation(
  operation: MembershipOperation,
) {
  return mutate(operation.account, (rows) =>
    enqueueMembershipOperation(rows, operation),
  );
}

export async function confirmMembershipOperation(
  account: string,
  operationId: string,
) {
  return mutate(account, (rows) =>
    acknowledgeMembershipOperation(rows, operationId),
  );
}

export async function retryMembershipOperation(
  account: string,
  operationId: string,
  cooldownUntil = 0,
) {
  return mutate(account, (rows) =>
    deferMembershipOperation(rows, operationId, Date.now(), cooldownUntil),
  );
}
