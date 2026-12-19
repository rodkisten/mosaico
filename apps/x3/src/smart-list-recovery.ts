import { accountId } from "./list-cache";
import {
  clearSmartListConflict,
  readSmartListConflict,
} from "./smart-list-conflict";
import { fetchRemoteSmartLists } from "./smart-list-remote";
import { updateSmartLists } from "./smart-list-store";

export async function recoverSmartList(owner: string, id: string) {
  if (accountId() !== owner || !navigator.locks) {
    throw Error("Conta ou bloqueio indisponível");
  }

  return navigator.locks.request(
    "x3-smart-list-scheduler:" + owner,
    async () => {
      if (!readSmartListConflict(owner, id)) {
        throw Error("Regra não está bloqueada");
      }

      const remote = await fetchRemoteSmartLists(owner);
      const current = remote.find((item) => item.id === id);

      if (accountId() !== owner) {
        throw Error("Conta alterada");
      }

      if (!current) {
        throw Error("Regra remota não encontrada");
      }

      const { revision, ...rule } = current;

      return updateSmartLists(owner, (rules) => {
        if (!rules.some((item) => item.id === id)) {
          throw Error("Regra local não encontrada");
        }

        const key = "x3:smart-list-revisions:" + owner;
        const revisions = JSON.parse(
          localStorage.getItem(key) ?? "{}",
        ) as Record<string, number>;

        revisions[id] = revision;
        localStorage.setItem(key, JSON.stringify(revisions));

        return rules.map((item) =>
          item.id === id
            ? {
                ...rule,
                enabled: false,
                allowRemovals: false,
                nextRunAt: Date.now(),
              }
            : item,
        );
      });
    },
  );
}

export function approveSmartListRecovery(owner: string, id: string) {
  if (accountId() !== owner) {
    throw Error("Conta alterada");
  }

  clearSmartListConflict(owner, id);
}
