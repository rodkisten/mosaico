import { accountId } from "./list-cache";
import { fetchMembers, ownedLists } from "./list-api";
import { planSmartList } from "./smart-list-plan";
import type { MembershipSnapshot, SmartListRule } from "./smart-list-plan";

export class SmartListOwnershipError extends Error {}

export async function previewSmartList(
  rule: SmartListRule,
  signal: AbortSignal,
) {
  const owner = accountId();
  if (!owner) throw Error("Sessão indisponível");
  const sources = new Set(rule.sourceIds);
  if (!sources.size || sources.has(rule.targetId)) {
    throw Error("Origens inválidas");
  }

  const own = new Set((await ownedLists(signal)).map((list) => list.id));
  signal.throwIfAborted();
  if (accountId() !== owner) throw Error("Conta alterada");
  if ([...sources, rule.targetId].some((id) => !own.has(id))) {
    throw new SmartListOwnershipError(
      "Origem ou destino não confirmado como lista própria.",
    );
  }

  const snapshots: MembershipSnapshot[] = [];
  for (const listId of [...sources, rule.targetId]) {
    signal.throwIfAborted();
    if (accountId() !== owner) throw Error("Conta alterada");
    const members = await fetchMembers(listId, signal);
    signal.throwIfAborted();
    if (accountId() !== owner) throw Error("Conta alterada");
    const userIds = members.map((member) => member.userId ?? "");
    snapshots.push({
      listId,
      userIds,
      complete: userIds.every((id) => /^\d+$/.test(id)),
    });
  }

  return {
    owner,
    rule,
    plan: planSmartList(rule, snapshots),
    capturedAt: Date.now(),
  };
}
