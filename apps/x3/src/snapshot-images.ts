import type { Snapshot } from "./mosaico-refresh";

function optionalHttpUrl(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 2048) return undefined;
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) &&
      !url.username &&
      !url.password
      ? value
      : undefined;
  } catch {
    return undefined;
  }
}

export function normalizeSnapshotImages(snapshot: Snapshot): Snapshot {
  return {
    ...snapshot,
    imageUrl: optionalHttpUrl(snapshot.imageUrl),
    members: snapshot.members.map((member) => ({
      ...member,
      avatarUrl: optionalHttpUrl(member.avatarUrl),
    })),
  };
}
