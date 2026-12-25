import { validAccountId } from "./account-policy";

export async function hasAccountList(
  db: D1Database,
  account: string,
  listId: string,
): Promise<boolean> {
  if (!validAccountId(account) || !validAccountId(listId)) {
    return false;
  }

  const row = await db
    .prepare(`
      SELECT 1 AS allowed
      FROM security_account_lists
      WHERE account_id = ?
        AND list_id = ?
        AND revoked_at IS NULL
    `)
    .bind(account, listId)
    .first<{ allowed: number }>();

  return row?.allowed === 1;
}

export async function ownsOperation(
  db: D1Database,
  account: string,
  operationId: string,
): Promise<boolean> {
  if (!validAccountId(account) || !operationId) {
    return false;
  }

  const row = await db
    .prepare(`
      SELECT 1 AS allowed
      FROM security_operation_accounts
      WHERE account_id = ?
        AND operation_id = ?
    `)
    .bind(account, operationId)
    .first<{ allowed: number }>();

  return row?.allowed === 1;
}

export async function ownsRefresh(
  db: D1Database,
  account: string,
  refreshId: string,
): Promise<boolean> {
  if (!validAccountId(account) || !refreshId) {
    return false;
  }

  const row = await db
    .prepare(`
      SELECT 1 AS allowed
      FROM security_refresh_accounts AS a
      JOIN refreshes AS r
        ON r.id = a.refresh_id
      JOIN security_account_lists AS l
        ON l.list_id = r.list_id
        AND l.account_id = a.account_id
      WHERE a.account_id = ?
        AND a.refresh_id = ?
        AND l.revoked_at IS NULL
    `)
    .bind(account, refreshId)
    .first<{ allowed: number }>();

  return row?.allowed === 1;
}
