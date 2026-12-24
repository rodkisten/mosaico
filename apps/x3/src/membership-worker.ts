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
  },

  defer: async (operation, cooldownUntil) => {
    await retryMembershipOperation(
      operation.account,
      operation.operationId,
      cooldownUntil,
    );
  },
};

async function drain(account: string, signal: AbortSignal) {
  if (
    !account ||
    account !== accountId() ||
    !navigator.onLine ||
    readXCooldown(account) > Date.now()
  ) {
    return;
  }

  const locks = navigator.locks;

  // A durable executor must not fall back to an
  // in-memory lock when multiple tabs can process
  // the same persisted operation.
  if (!locks) return;

  await locks.request(
    "x3:membership-worker:" + account,
    {
      mode: "exclusive",
      ifAvailable: true,
    },
    async (lock) => {
      if (!lock || signal.aborted) return;

      const rows = await readMembershipOutbox(account);

      const due = dueMembershipOperations(rows, account, Date.now());

      for (const operation of due) {
        if (
          signal.aborted ||
          account !== accountId() ||
          !navigator.onLine ||
          readXCooldown(account) > Date.now()
        ) {
          break;
        }

        const operationSignal = AbortSignal.any([
          signal,
          AbortSignal.timeout(OPERATION_TIMEOUT),
        ]);

        const result = await executeMembershipOperation(
          operation,
          deps,
          operationSignal,
        );

        if (result !== "confirmed") {
          break;
        }
      }
    },
  );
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
