import { accountId } from "./list-cache";
import { addMember, removeMember } from "./list-api";
import { previewSmartList } from "./smart-list-preview";
import { subscribeSocialActions } from "./social-events";
import type { SmartListRule } from "./smart-list-plan";

export async function executeSmartListStep(
  rule: SmartListRule,
  signal: AbortSignal,
  allowRemovals = false,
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
      const relevant = new Set([...rule.sourceIds, rule.targetId]);
      const unsubscribe = subscribeSocialActions((event) => {
        if ("listId" in event && relevant.has(event.listId)) {
          changed = true;
        }
      });

      try {
        const { plan } = await previewSmartList(rule, signal);
        signal.throwIfAborted();
        if (owner !== accountId()) throw Error("Conta alterada");
        if (changed || !plan.complete) {
          return { status: "stale" as const, plan };
        }

        const addition = plan.additions[0];
        if (addition) {
          await addMember(rule.targetId, addition, signal);
          return { status: "added" as const, userId: addition };
        }

        const removal = plan.removals[0];
        if (removal && allowRemovals) {
          await removeMember(rule.targetId, removal, signal);
          return { status: "removed" as const, userId: removal };
        }

        return {
          status: removal ? "approval-required" as const : "synced" as const,
          plan,
        };
      } finally {
        unsubscribe();
      }
    },
  );
}
