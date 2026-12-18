import type { Member } from "./list-cache";

function enrichedName(member: Member): boolean {
  return Boolean(
    member.name?.trim() &&
    member.name.trim().toLowerCase() !== member.handle.toLowerCase(),
  );
}

export function mergeMembers(previous: Member[], incoming: Member[]): Member[] {
  const result = new Map<string, Member>();

  for (const member of [...previous, ...incoming]) {
    const key = member.listId + ":" + member.handle.toLowerCase();
    const old = result.get(key);

    if (!old) {
      result.set(key, { ...member });
      continue;
    }

    if (old.userId && member.userId && old.userId !== member.userId) {
      result.set(key, { ...member });
      continue;
    }

    result.set(key, {
      ...old,
      ...member,
      name: enrichedName(member) ? member.name : old.name || member.handle,
      avatar: member.avatar || old.avatar,
      userId: member.userId || old.userId,
    });
  }

  return [...result.values()];
}
