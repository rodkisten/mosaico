import { z } from "zod";

export const MAX_STAGING_PAGES = 400;
export const MAX_STAGING_PAGE_MEMBERS = 250;
export const MAX_STAGING_PAGE_BYTES = 128 * 1024;
export const STAGING_TTL_MS = 30 * 60 * 1000;

const identity = z.string().regex(/^\d{1,30}$/);
const cursor = z.string().min(1).max(2048).nullable();

const memberSchema = z
  .object({
    id: identity,
    username: z.string().min(1).max(100),
    name: z.string().max(200).optional(),
    avatarUrl: z.url().max(2048).optional(),
  })
  .strict();

const pageSchema = z
  .object({
    sequence: z
      .number()
      .int()
      .min(0)
      .max(MAX_STAGING_PAGES - 1),
    cursor,
    nextCursor: cursor,
    members: z.array(memberSchema).max(MAX_STAGING_PAGE_MEMBERS),
  })
  .strict();

export function parseStagingPage(value: unknown) {
  const parsed = pageSchema.safeParse(value);

  if (!parsed.success) return null;

  const page = parsed.data;

  if ((page.sequence === 0) !== (page.cursor === null)) {
    return null;
  }

  if (page.cursor !== null && page.cursor === page.nextCursor) {
    return null;
  }

  const payload = JSON.stringify(page.members);

  if (new TextEncoder().encode(payload).length > MAX_STAGING_PAGE_BYTES) {
    return null;
  }

  return {
    sequence: page.sequence,
    cursor: page.cursor,
    nextCursor: page.nextCursor,
    payload,
  };
}

export async function stagingPageDigest(
  page: NonNullable<ReturnType<typeof parseStagingPage>>,
): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(page));

  const hash = await crypto.subtle.digest("SHA-256", bytes);

  return Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
