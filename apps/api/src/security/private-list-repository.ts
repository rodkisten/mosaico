import { validAccountId } from "./account-policy";

export async function readPrivateSnapshot(
  db: D1Database,
  account: string,
  listId: string,
) {
  if (!validAccountId(account) || !validAccountId(listId)) {
    return null;
  }

  return db
    .prepare(`
      SELECT s.observed_at, s.revision
      FROM security_list_snapshots AS s
      JOIN security_account_lists AS a
        ON a.account_id = s.account_id
        AND a.list_id = s.list_id
      WHERE s.account_id = ?
        AND s.list_id = ?
        AND a.revoked_at IS NULL
    `)
    .bind(account, listId)
    .first<{
      observed_at: number;
      revision: number;
    }>();
}

export async function updateAccountListPreferences(
  db: D1Database,
  account: string,
  listId: string,
  following: boolean | undefined,
  pinned: boolean | undefined,
): Promise<boolean> {
  if (!validAccountId(account) || !validAccountId(listId)) {
    return false;
  }

  if (following === undefined && pinned === undefined) {
    return false;
  }

  const result = await db
    .prepare(`
      UPDATE security_account_lists
      SET following = COALESCE(?, following),
          pinned = COALESCE(?, pinned)
      WHERE account_id = ?
        AND list_id = ?
        AND revoked_at IS NULL
    `)
    .bind(
      following === undefined ? null : Number(following),
      pinned === undefined ? null : Number(pinned),
      account,
      listId,
    )
    .run();

  return result.meta.changes === 1;
}
