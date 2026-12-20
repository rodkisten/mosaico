import { accountId } from "./list-cache";
import {
  ownedLists,
  fetchMembers,
  addMember,
  hasOwnedListMember,
} from "./list-api";
import { mosaicoPages } from "./mosaico-client";
import { syncMosaicoList } from "./mosaico-sync";
import { readXCooldown } from "./x-rate-limit";
import { OperationLease } from "./mosaico-operation-lease";

type Operation = {
  id: string;
  status: string;
  payload: string;
  lease_until?: number;
  retry_at?: number;
  cooldown_until?: number;
  account_id?: string;
};
type Payload = {
  sourceListId: string;
  targetListId: string;
  userIds: string[];
};

function assertAccount(account: string, signal: AbortSignal) {
  signal.throwIfAborted();
  if (account !== accountId()) throw Error("Conta alterada");
}

function validatePayload(operation: Operation): Payload {
  const payload = JSON.parse(operation.payload) as Payload;
  const { sourceListId, targetListId, userIds } = payload;
  if (
    !Array.isArray(userIds) ||
    !userIds.length ||
    userIds.length > 80 ||
    sourceListId === targetListId ||
    ![sourceListId, targetListId, ...userIds].every(
      (value) => typeof value === "string" && /^\d{1,30}$/.test(value),
    )
  ) {
    throw Error("Payload inválido");
  }
  return { ...payload, userIds: [...new Set(userIds)] };
}

async function loadOperation(id: string, account: string, signal: AbortSignal) {
  assertAccount(account, signal);
  const operations = await mosaicoPages<Operation>(account, "/operations");
  assertAccount(account, signal);
  const operation = operations.find((o) => o.id === id);
  if (
    !operation ||
    (operation.account_id && operation.account_id !== account) ||
    Math.max(operation.retry_at ?? 0, operation.cooldown_until ?? 0) >
      Date.now() ||
    (operation.status !== "pending" &&
      !(
        operation.status === "running" &&
        (operation.lease_until ?? 0) <= Date.now()
      ))
  ) {
    throw Error("Operação indisponível para esta conta");
  }
  return validatePayload(operation);
}

async function verifyLists(
  payload: Payload,
  account: string,
  signal: AbortSignal,
) {
  const { sourceListId, targetListId } = payload;
  const owned = new Set((await ownedLists(signal)).map((list) => list.id));
  assertAccount(account, signal);
  if (!owned.has(sourceListId) || !owned.has(targetListId)) {
    throw Error("Origem e destino devem pertencer à conta");
  }
}

async function confirmMember(
  lease: OperationLease,
  listId: string,
  userId: string,
) {
  await lease.renew();
  if (await hasOwnedListMember(listId, userId, lease.signal)) {
    lease.guard();
    return;
  }
  await lease.renew();
  try {
    await addMember(listId, userId, lease.signal, lease.guard);
  } catch (error) {
    // A failed response is not proof the mutation failed. Never repeat it
    // here; the next lease will also inspect current membership first.
    lease.guard();
    if (!(await hasOwnedListMember(listId, userId, lease.signal))) throw error;
    lease.guard();
    return;
  }
  lease.guard();
  if (!(await hasOwnedListMember(listId, userId, lease.signal))) {
    throw Error("Inclusão não confirmada");
  }
  lease.guard();
}

async function recoverConfirmed(lease: OperationLease) {
  const members = await lease.request<
    Array<{ user_id: string; status: string }>
  >("GET", "/members");
  lease.guard();
  if (!Array.isArray(members)) throw Error("Checkpoints inválidos");
  return new Set(
    members
      .filter((member) => member.status === "complete")
      .map((member) => member.user_id),
  );
}

async function processCopy(
  lease: OperationLease,
  payload: Payload,
  progress: (done: number, total: number) => void,
) {
  const { sourceListId, targetListId, userIds } = payload;
  const confirmed = await recoverConfirmed(lease);
  const pending = userIds.filter((userId) => !confirmed.has(userId));
  const source = new Set(
    (await fetchMembers(sourceListId, lease.signal)).map(
      (member) => member.userId,
    ),
  );
  lease.guard();
  if (!pending.every((userId) => source.has(userId))) {
    throw Error("Origem não confirma os membros pendentes");
  }

  let done = userIds.length - pending.length;
  progress(done, userIds.length);
  for (const userId of pending) {
    await confirmMember(lease, targetListId, userId);
    await lease.request("POST", "/members/" + userId, { status: "complete" });
    lease.guard();
    progress(++done, userIds.length);
  }
  await lease.renew();
  await lease.release({
    status: "complete",
    detail: "Confirmados: " + done + "/" + userIds.length,
  });
}

async function executeClaim(
  account: string,
  id: string,
  progress: (done: number, total: number) => void,
  signal: AbortSignal,
) {
  const payload = await loadOperation(id, account, signal);
  await verifyLists(payload, account, signal);
  if (readXCooldown(account) > Date.now()) throw Error("X em cooldown");
  const lease = await OperationLease.claim(
    account,
    "/operations/" + id,
    signal,
  );
  try {
    lease.start();
    await processCopy(lease, payload, progress);
  } catch (error) {
    const until = readXCooldown(account);
    await lease
      .release({
        status: "failed",
        retry: true,
        detail: "Cópia interrompida; checkpoints preservados.",
        ...(until > Date.now() ? { cooldown: { action: "read", until } } : {}),
      })
      .catch(() => {});
    throw error;
  } finally {
    lease.stop();
  }
  await syncMosaicoList(payload.targetListId, progress, signal);
}

export async function executeMosaicoCopy(
  id: string,
  progress: (done: number, total: number) => void,
  signal: AbortSignal,
) {
  const account = accountId();
  if (!account || !/^[a-f0-9-]{36}$/i.test(id)) {
    throw Error("Operação inválida");
  }
  if (!navigator.locks) throw Error("Web Locks indisponível");
  return navigator.locks.request("x3:mosaico:operations:" + account, () =>
    executeClaim(account, id, progress, signal),
  );
}
