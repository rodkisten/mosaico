import type { SmartListSchedule } from "./smart-list-store";

export type SmartListConflict = {
  reason: "recovered" | "revision" | "missing";
  at: number;
};

function key(owner: string, id: string) {
  return `x3:smart-list-conflict:${owner}:${id}`;
}

export function readSmartListConflict(
  owner: string,
  id: string,
): SmartListConflict | null {
  const raw = localStorage.getItem(key(owner, id));
  return raw ? JSON.parse(raw) : null;
}

export function blockSmartList(
  owner: string,
  id: string,
  reason: SmartListConflict["reason"],
) {
  localStorage.setItem(
    key(owner, id),
    JSON.stringify({ reason, at: Date.now() }),
  );
}

export function smartListConfiguration(rule: SmartListSchedule) {
  return JSON.stringify([
    rule.targetId,
    [...rule.sourceIds].sort(),
    rule.enabled,
    rule.allowRemovals,
    rule.intervalMs,
  ]);
}

export function smartListSyncDecision(
  local: SmartListSchedule,
  remote: (SmartListSchedule & { revision: number }) | undefined,
  revision: number | undefined,
  blocked: boolean,
) {
  if (blocked) return "blocked";
  if (!remote) return revision ? "missing" : "create";

  if (smartListConfiguration(local) === smartListConfiguration(remote)) {
    return "unchanged";
  }

  return revision === remote.revision ? "update" : "conflict";
}

export function clearSmartListConflict(owner: string, id: string) {
  localStorage.removeItem(key(owner, id));
}
