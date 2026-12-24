import { accountId, updateCachedValue, type List } from "./list-cache";

import {
  addMember,
  removeMember,
  hasOwnedListMember,
  profileListSlots,
} from "./list-api";

import {
  confirmMembershipOperation,
  readMembershipOutbox,
  retryMembershipOperation,
} from "./membership-outbox-store";

import {
  dueMembershipOperations,
  type MembershipOperation,
} from "./membership-outbox";

import {
  executeMembershipOperation,
  type MembershipExecutorDependencies,
} from "./membership-executor";

import { readXCooldown } from "./x-rate-limit";
import { confirmListUsage } from "./frecency-store";

import {
  claimMembershipLease,
  relinquishMembershipLease,
} from "./membership-lease-store";

import { MEMBERSHIP_LEASE_MS } from "./membership-lease";

import { type Confirmed } from "./profile-lists";

const INTERVAL = 5_000;
const OPERATION_TIMEOUT = 60_000;

let installed = false;

async function reconcile(operation: MembershipOperation, signal: AbortSignal) {
  const { account, handle, userId, listId, selected } = operation;

  const slots = await profileListSlots(handle, signal);

  signal.throwIfAborted();

  if (account !== accountId() || slots.userId !== userId) {
    throw Error("Identidade alterada");
  }

  if (!slots.lists.some((row) => row.id === listId)) {
    throw Error("Lista própria não confirmada");
  }

  const actual = slots.memberships.some((row) => row.id === listId);

  if (actual !== selected) {
    throw Error("Membership ainda não confirmado");
  }

  await updateCachedValue<List[]>(
    "profile-memberships:" + handle.toLowerCase(),
    [],
    () => slots.memberships,
    account,
  );

  await updateCachedValue<Confirmed>(
    "confirmed-memberships",
    {},
    (rows) => {
      const next = { ...rows };
      const key = listId + ":" + userId;

      if (selected) {
        next[key] = {
          handle,
          userId,
          listId,
        };
      } else {
        delete next[key];
      }

      return next;
    },
    account,
  );

  if (account === accountId()) {
    document.dispatchEvent(new Event("x3:membership-changed"));
  }
}

const deps: MembershipExecutorDependencies = {
  account: accountId,
  online: () => navigator.onLine !== false,
  now: Date.now,
  cooldown: readXCooldown,

  current: (operation, signal) =>
    hasOwnedListMember(operation.listId, operation.userId, signal),

  mutate: async (operation, signal) => {
    signal.throwIfAborted();

    const guard = () => !signal.aborted && accountId() === operation.account;

    if (!guard()) {
      throw Error("Conta alterada");
    }

    if (operation.selected) {
      await addMember(operation.listId, operation.userId, signal, guard);
    } else {
      await removeMember(operation.listId, operation.userId, signal, guard);
    }
  },

  reconcile,

  confirm: async (operation) => {
    await confirmMembershipOperation(operation.account, operation.operationId);

    if (operation.selected && operation.account === accountId()) {
      await confirmListUsage(operation.listId, operation.account).catch(
        () => {},
      );
    }
  },

  defer: async (operation, cooldownUntil) => {
    await retryMembershipOperation(
      operation.account,
      operation.operationId,
      cooldownUntil,
    );
  },
};

async function drainWithMembershipLease(account: string, signal: AbortSignal) {
  if (
    !account ||
    account !== accountId() ||
    signal.aborted ||
    !navigator.onLine ||
    readXCooldown(account) > Date.now()
  ) {
    return;
  }

  // Each acquisition gets a unique owner. A stale
  // invocation cannot release a successor's lease.
  const owner = crypto.randomUUID();
  const startedAt = Date.now();

  if (!(await claimMembershipLease(account, owner))) {
    return;
  }

  try {
    const remaining = startedAt + MEMBERSHIP_LEASE_MS - Date.now() - 5_000;

    if (remaining <= 0) return;

    const operationSignal = AbortSignal.any([
      signal,
      AbortSignal.timeout(Math.min(OPERATION_TIMEOUT, remaining)),
    ]);

    operationSignal.throwIfAborted();

    if (
      account !== accountId() ||
      !navigator.onLine ||
      readXCooldown(account) > Date.now()
    ) {
      return;
    }

    const rows = await readMembershipOutbox(account);

    operationSignal.throwIfAborted();

    const operation = dueMembershipOperations(rows, account, Date.now())[0];

    if (!operation) return;

    await executeMembershipOperation(operation, deps, operationSignal);
  } finally {
    await relinquishMembershipLease(account, owner).catch(() => {
      // The lease expires naturally if the account
      // changes or persistent storage is unavailable.
    });
  }
}

async function drain(account: string, signal: AbortSignal) {
  await drainWithMembershipLease(account, signal);
}

export function installMembershipWorker() {
  if (installed) return () => {};

  installed = true;

  const controller = new AbortController();

  let running = false;

  const tick = async () => {
    if (running || controller.signal.aborted) {
      return;
    }

    running = true;

    try {
      await drain(accountId(), controller.signal);
    } catch {
      // Preserve the durable outbox. The next tick
      // can retry without discarding pending work.
    } finally {
      running = false;
    }
  };

  const wake = () => {
    void tick();
  };

  const timer = window.setInterval(wake, INTERVAL);

  window.addEventListener("online", wake);

  document.addEventListener("x3:membership-outbox-changed", wake);

  wake();

  return () => {
    controller.abort();

    window.clearInterval(timer);

    window.removeEventListener("online", wake);

    document.removeEventListener("x3:membership-outbox-changed", wake);

    installed = false;
  };
}
