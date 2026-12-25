import { validAccountId } from "./account-policy";

function assertAccount(account: string) {
  if (!validAccountId(account)) {
    throw Error("INVALID_ACCOUNT");
  }
}

export async function readAccountLists(
  db: D1Database,
  account: string,
  after: string,
) {
  assertAccount(account);

  const result = await db
    .prepare(`
      SELECT
        l.id,
        l.name,
        l.owner_id,
        l.description,
        l.updated_at,
        l.refreshed_at,
        l.image_url,
        l.owner_profile,
        a.following,
        a.pinned,
        CASE WHEN EXISTS (
        SELECT 1 FROM security_list_snapshots AS s
        WHERE s.account_id = a.account_id
          AND s.list_id = l.id
      ) THEN (
        SELECT COUNT(*)
        FROM security_list_members AS m
        WHERE m.account_id = a.account_id
          AND m.list_id = l.id
      ) ELSE NULL END AS member_count
      FROM security_account_lists AS a
      JOIN lists AS l ON l.id = a.list_id
      WHERE a.account_id = ?
        AND a.revoked_at IS NULL
        AND l.id > ?
      ORDER BY l.id
      LIMIT 101
    `)
    .bind(account, after)
    .all<{ id: string }>();

  const items = result.results.slice(0, 100);

  return {
    items,
    nextCursor: result.results.length > 100 ? (items.at(-1)?.id ?? null) : null,
  };
}

export async function readAccountListMembers(
  db: D1Database,
  account: string,
  listId: string,
  after: string,
) {
  assertAccount(account);

  if (!validAccountId(listId)) {
    throw Error("INVALID_LIST");
  }

  const result = await db
    .prepare(`
      SELECT
        m.user_id,
        m.profile,
        m.joined_at
      FROM security_account_lists AS a
      JOIN security_list_members AS m
        ON m.account_id = a.account_id
        AND m.list_id = a.list_id
      WHERE a.account_id = ?
        AND a.list_id = ?
        AND a.revoked_at IS NULL
        AND m.user_id > ?
      ORDER BY m.user_id
      LIMIT 101
    `)
    .bind(account, listId, after)
    .all<{
      user_id: string;
      profile: string;
      joined_at: number;
    }>();

  const items = result.results.slice(0, 100);

  return {
    items: items.map((row) => ({
      ...row,
      profile: JSON.parse(row.profile) as unknown,
    })),
    nextCursor:
      result.results.length > 100 ? (items.at(-1)?.user_id ?? null) : null,
  };
}
