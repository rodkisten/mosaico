import { accountId } from "./list-cache";
import { addMember, removeMember } from "./list-api";
import { previewSmartList } from "./smart-list-preview";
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
        const { plan, source } = await previewSmartList(rule, signal);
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
        const added: string[] = [];
        for (const addition of plan.additions.slice(0, 10)) {
          signal.throwIfAborted();
          if (owner !== accountId() || changed) break;
          expectedAddition = addition;
          await addMember(rule.targetId, addition, signal, guard);
          expectedAddition = undefined;
          revisions.set(rule.targetId, listRevision(owner, rule.targetId));
          added.push(addition);
          onConfirmed("add");
        }
        if (added.length) {
          return {
            status: "added" as const,
            userIds: added,
            remaining:
              changed ||
              plan.additions.length > added.length ||
              plan.removals.length > 0,
          };
        }
        if (changed) return { status: "stale" as const, plan };

        const removal = plan.removals[0];
        if (removal && allowRemovals && source === "x") {
          await removeMember(rule.targetId, removal, signal, guard);
          onConfirmed("remove");
          return {
            status: "removed" as const,
            userId: removal,
            remaining: plan.removals.length > 1,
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
