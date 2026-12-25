import { z } from "zod";

export const MAX_SNAPSHOT_MEMBERS = 10000;
export const MAX_SNAPSHOT_BYTES = 512 * 1024;

const identity = z.string().regex(/^\d{1,30}$/);

const profile = z
  .object({
    id: identity,
    username: z.string().min(1).max(100),
    name: z.string().max(200).optional(),
    avatarUrl: z.url().max(2048).optional(),
  })
  .strict();

const snapshotSchema = z
  .object({
    expectedRevision: z
      .number()
      .int()
      .min(0)
      .max(Number.MAX_SAFE_INTEGER - 1),
    members: z.array(profile).max(MAX_SNAPSHOT_MEMBERS),
  })
  .strict();

export function parseSnapshotPublication(value: unknown) {
  const parsed = snapshotSchema.safeParse(value);

  if (!parsed.success) return null;

  const ids = new Set<string>();

  for (const member of parsed.data.members) {
    if (ids.has(member.id)) return null;
    ids.add(member.id);
  }

  const payload = JSON.stringify(parsed.data.members);

  if (new TextEncoder().encode(payload).length > MAX_SNAPSHOT_BYTES) {
    return null;
  }

  return {
    expectedRevision: parsed.data.expectedRevision,
    payload,
    count: ids.size,
  };
}
