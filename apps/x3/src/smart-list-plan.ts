export interface MembershipSnapshot {
  listId: string;
  userIds: readonly string[];
  complete: boolean;
}

export interface SmartListRule {
  targetId: string;
  sourceIds: readonly string[];
}

export function planSmartList(
  rule: SmartListRule,
  snapshots: readonly MembershipSnapshot[],
) {
  const sources = new Set(rule.sourceIds);
  if (!sources.size || sources.has(rule.targetId)) {
    throw Error("Invalid smart list sources");
  }

  const byList = new Map(
    snapshots.map((snapshot) => [snapshot.listId, snapshot]),
  );
  if (byList.size !== snapshots.length) {
    throw Error("Duplicate membership snapshots");
  }

  const target = byList.get(rule.targetId);
  const desired = new Set<string>();
  let complete = true;

  for (const id of sources) {
    const snapshot = byList.get(id);
    if (!snapshot?.complete) complete = false;
    for (const userId of snapshot?.userIds ?? []) {
      if (!/^\d+$/.test(userId)) {
        complete = false;
        continue;
      }
      desired.add(userId);
    }
  }

  const current = new Set(target?.userIds ?? []);
  const safe = Boolean(
    target?.complete && [...current].every((id) => /^\d+$/.test(id)),
  );
  const additions = safe
    ? [...desired].filter((id) => !current.has(id)).sort()
    : [];
  const removals =
    safe && complete
      ? [...current].filter((id) => !desired.has(id)).sort()
      : [];

  return {
    additions,
    removals,
    complete: safe && complete,
    desiredCount: desired.size,
  };
}
