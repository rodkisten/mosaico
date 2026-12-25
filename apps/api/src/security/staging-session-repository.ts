import { validAccountId } from "./account-policy";
import { STAGING_TTL_MS } from "./snapshot-staging";

export async function createStagingSession(
  db: D1Database,
  principalId: string,
  account: string,
  listId: string,
  expectedRevision: number,
) {
  if (
    !principalId ||
    !validAccountId(account) ||
    !validAccountId(listId) ||
    !Number.isSafeInteger(expectedRevision) ||
    expectedRevision < 0 ||
    expectedRevision >= Number.MAX_SAFE_INTEGER
  ) {
    return null;
  }

  const id = crypto.randomUUID();
  const now = Date.now();
  const expiresAt = now + STAGING_TTL_MS;

  const result = await db
    .prepare(`
      INSERT INTO security_snapshot_ingestions (
        id, principal_id, account_id, list_id,
        expected_revision, created_at, expires_at
      )
      SELECT ?, p.id, a.account_id, a.list_id, ?, ?, ?
      FROM security_account_lists AS a
      JOIN security_account_grants AS g
        ON g.account_id = a.account_id
      JOIN security_principals AS p
        ON p.id = g.principal_id
      WHERE a.account_id = ?
        AND a.list_id = ?
        AND p.id = ?
        AND a.revoked_at IS NULL
        AND p.disabled_at IS NULL
        AND g.revoked_at IS NULL
        AND g.permission IN ('write', 'admin')
        AND COALESCE((
          SELECT revision
          FROM security_list_snapshots
          WHERE account_id = a.account_id
            AND list_id = a.list_id
        ), 0) = ?
    `)
    .bind(
      id,
      expectedRevision,
      now,
      expiresAt,
      account,
      listId,
      principalId,
      expectedRevision,
    )
    .run();

  return result.meta.changes === 1 ? { id, expiresAt, expectedRevision } : null;
}
