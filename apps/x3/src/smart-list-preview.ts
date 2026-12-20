import { accountId } from "./list-cache";
import { hasMosaicoCredential, mosaicoPages } from "./mosaico-client";
import { fetchMembers, ownedLists } from "./list-api";
import { planSmartList } from "./smart-list-plan";
import type { MembershipSnapshot, SmartListRule } from "./smart-list-plan";

export class SmartListOwnershipError extends Error {}

export async function previewSmartList(
  rule: SmartListRule,
  signal: AbortSignal,
  forceLive = false,
) {
  const owner = accountId();
  if (!owner) throw Error("Sessão indisponível");
  const sources = new Set(rule.sourceIds);
  if (!sources.size || sources.has(rule.targetId)) {
    throw Error("Origens inválidas");
  }

  if (!forceLive && (await hasMosaicoCredential(owner))) {
    try {
      const catalog = await mosaicoPages<{
        id: string;
        owner_id: string;
        member_count: number;
        refreshed_at: string | number | null;
      }>(owner, "/lists");
      const snapshots: MembershipSnapshot[] = [];
      for (const listId of [...sources, rule.targetId]) {
        signal.throwIfAborted();
        if (accountId() !== owner) throw Error("Conta alterada");
        const row = catalog.find((item) => item.id === listId);
        const refreshed =
          typeof row?.refreshed_at === "number"
            ? row.refreshed_at
            : Date.parse(row?.refreshed_at ?? "");
        if (
          !row ||
          row.owner_id !== owner ||
          !Number.isFinite(refreshed) ||
          refreshed > Date.now() ||
          Date.now() - refreshed > 15 * 60_000
        ) {
          throw Error("Snapshot Mosaico desatualizado");
        }
        const members = await mosaicoPages<{ user_id: string }>(
          owner,
          "/lists/" + listId + "/members",
        );
        const userIds = [...new Set(members.map((member) => member.user_id))];
        if (
          userIds.length !== row.member_count ||
          !userIds.every((id) => /^\d+$/.test(id))
        ) {
          throw Error("Snapshot Mosaico incompleto");
        }
        snapshots.push({ listId, userIds, complete: true });
      }
      signal.throwIfAborted();
      if (accountId() !== owner) throw Error("Conta alterada");
      const plan = planSmartList(rule, snapshots);
      return {
        owner,
        rule,
        plan,
        snapshots,
        capturedAt: Date.now(),
        source: "mosaico" as const,
      };
    } catch {
      signal.throwIfAborted();
      if (accountId() !== owner) throw Error("Conta alterada");
    }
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
    source: "x" as const,
  };
}
