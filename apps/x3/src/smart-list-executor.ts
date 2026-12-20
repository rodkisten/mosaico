import { readXCooldown } from "./x-rate-limit";
import { accountId, read, save } from "./list-cache";
import { addMember, hasOwnedListMember, removeMember } from "./list-api";
import { previewSmartList } from "./smart-list-preview";
import {
  checkpointSmartListRemoteMember,
  createSmartListRemoteOperation,
  finishSmartListRemoteOperation,
  renewSmartListRemoteOperation,
} from "./smart-list-operations";
import type { SmartListRemoteOperation } from "./smart-list-operations";
import { listRevision, subscribeSocialActions } from "./social-events";
import type { SmartListRule } from "./smart-list-plan";

export async function executeSmartListStep(
  rule: SmartListRule,
  signal: AbortSignal,
  allowRemovals = false,
  assertRuleCurrent: () => void = () => {},
  onConfirmed: (action: "add" | "remove") => void = () => {},
) {
  const owner = accountId();
  if (!owner || !navigator.locks) {
    throw Error("Executor exclusivo indisponível");
  }

  return navigator.locks.request(
    "x3-smart-list:" + owner,
    { signal },
    async () => {
      let changed = false;
      let expectedAddition: string | undefined;
      const relevant = new Set([...rule.sourceIds, rule.targetId]);
      const revisions = new Map(
        [...relevant].map((id) => [id, listRevision(owner, id)]),
      );
      const revisionChanged = () =>
        [...revisions].some(
          ([id, revision]) => listRevision(owner, id) !== revision,
        );
      const unsubscribe = subscribeSocialActions((event) => {
        if ("listId" in event && relevant.has(event.listId)) {
          if (
            event.action === "add-to-list" &&
            event.listId === rule.targetId &&
            event.userId === expectedAddition
          )
            return;
          changed = true;
        }
      });

      try {
        const { plan, source, snapshots } = await previewSmartList(
          rule,
          signal,
        );
        signal.throwIfAborted();
        if (owner !== accountId()) throw Error("Conta alterada");
        if (changed || revisionChanged() || !plan.complete) {
          return { status: "stale" as const, plan };
        }

        const guard = () => {
          signal.throwIfAborted();
          assertRuleCurrent();
          if (changed || revisionChanged() || owner !== accountId()) {
            throw Error("Snapshot invalidado antes do envio");
          }
        };
        const queueKey = "smart-list:pending:" + rule.targetId;
        const previous = await read<{
          sources: string;
          pending: string[];
          confirmed: string[];
          inFlight?: string;
          remote?: SmartListRemoteOperation[];
        } | null>(queueKey, null, owner);
        const sources = JSON.stringify([...rule.sourceIds].sort());
        const priorRemote =
          previous?.sources === sources ? (previous.remote ?? []) : [];
        const confirmed = new Set(
          source === "mosaico" && previous?.sources === sources
            ? previous.confirmed.filter((id) => plan.additions.includes(id))
            : [],
        );
        for (const operation of priorRemote) {
          for (const userId of operation.userIds) {
            if (!plan.additions.includes(userId)) confirmed.add(userId);
          }
        }
        let pending = plan.additions.filter((id) => !confirmed.has(id));
        let inFlight =
          previous?.sources === sources ? previous.inFlight : undefined;
        let remote =
          source === "mosaico" && previous?.sources === sources
            ? await Promise.all(
                priorRemote.map((operation) =>
                  renewSmartListRemoteOperation(owner, operation),
                ),
              )
            : [];
        const persist = () =>
          save(
            queueKey,
            {
              sources,
              pending,
              confirmed: [...confirmed],
              inFlight,
              remote,
            },
            owner,
          );
        guard();
        await persist();
        if (source === "mosaico" && pending.length) {
          const bySource = new Map<string, string[]>();
          for (const userId of pending) {
            const sourceListId = snapshots
              ?.filter((snapshot) => snapshot.listId !== rule.targetId)
              .find((snapshot) => snapshot.userIds.includes(userId))?.listId;
            if (!sourceListId) continue;
            const group = bySource.get(sourceListId) ?? [];
            group.push(userId);
            bySource.set(sourceListId, group);
          }
          for (const [sourceListId, userIds] of bySource) {
            if (
              remote.some(
                (operation) =>
                  operation.sourceListId === sourceListId &&
                  userIds.every((userId) => operation.userIds.includes(userId)),
              )
            )
              continue;
            try {
              remote.push(
                await createSmartListRemoteOperation(
                  owner,
                  sourceListId,
                  rule.targetId,
                  userIds.slice(0, 80),
                ),
              );
              await persist();
            } catch {
              // Local IndexedDB remains the fallback queue when Mosaico is offline.
            }
          }
        }
        if (pending.length && readXCooldown(owner) > Date.now()) {
          throw Error(
            "X temporariamente limitado. Aguarde " +
              Math.ceil((readXCooldown(owner) - Date.now()) / 1000) +
              " segundos",
          );
        }
        const added: string[] = [];
        for (const addition of [...pending]
          .sort((a, b) => Number(b === inFlight) - Number(a === inFlight))
          .slice(0, 10)) {
          signal.throwIfAborted();
          if (owner !== accountId() || changed) break;
          expectedAddition = addition;
          const recovering = inFlight === addition;
          inFlight = addition;
          await persist();
          guard();
          if (
            !recovering ||
            !(await hasOwnedListMember(rule.targetId, addition, signal))
          ) {
            guard();
            await addMember(rule.targetId, addition, signal, guard);
          }
          inFlight = undefined;
          expectedAddition = undefined;
          revisions.set(rule.targetId, listRevision(owner, rule.targetId));
          added.push(addition);
          confirmed.add(addition);
          pending = pending.filter((id) => id !== addition);
          for (const operation of remote) {
            if (operation.userIds.includes(addition)) {
              await checkpointSmartListRemoteMember(owner, operation, addition);
            }
          }
          await persist();
          onConfirmed("add");
        }
        for (const operation of [...remote]) {
          if (
            operation.userIds.every((userId) => confirmed.has(userId)) &&
            (await finishSmartListRemoteOperation(owner, operation, true))
          ) {
            remote = remote.filter((item) => item.id !== operation.id);
          }
        }
        await persist();
        if (added.length) {
          return {
            status: "added" as const,
            userIds: added,
            remaining:
              changed || pending.length > 0 || plan.removals.length > 0,
          };
        }
        if (changed) return { status: "stale" as const, plan };

        let removal = plan.removals[0];
        if (removal && allowRemovals && source === "mosaico") {
          if (readXCooldown(owner) > Date.now()) {
            throw Error("X temporariamente limitado");
          }
          guard();
          const live = await previewSmartList(rule, signal, true);
          guard();
          if (!live.plan.complete || live.plan.additions.length) {
            return { status: "stale" as const, plan: live.plan };
          }
          removal = live.plan.removals[0];
        }
        if (removal && allowRemovals) {
          await removeMember(rule.targetId, removal, signal, guard);
          onConfirmed("remove");
          return {
            status: "removed" as const,
            userId: removal,
            remaining: true,
          };
        }

        return {
          status: removal
            ? ("approval-required" as const)
            : ("synced" as const),
          plan,
        };
      } finally {
        unsubscribe();
      }
    },
  );
}
