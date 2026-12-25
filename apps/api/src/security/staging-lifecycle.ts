import { validAccountId } from "./account-policy";

export const STAGING_RETENTION_MS = 24 * 60 * 60 * 1000;

export const STAGING_CLEANUP_BATCH = 20;

export async function cancelStagingSession(
  db: D1Database,
  principalId: string,
  account: string,
  ingestionId: string,
): Promise<boolean> {
  if (!principalId || !validAccountId(account) || !ingestionId) {
    return false;
  }

  const result = await db
    .prepare(`
      UPDATE security_snapshot_ingestions
      SET status = 'cancelled'
      WHERE id = ?
        AND account_id = ?
        AND principal_id = ?
        AND status IN ('open', 'sealed')
        AND EXISTS (
          SELECT 1
          FROM security_account_lists AS a
          JOIN security_account_grants AS g
            ON g.account_id = a.account_id
          JOIN security_principals AS p
            ON p.id = g.principal_id
          WHERE a.account_id =
            security_snapshot_ingestions.account_id
            AND a.list_id =
              security_snapshot_ingestions.list_id
            AND p.id =
              security_snapshot_ingestions.principal_id
            AND a.revoked_at IS NULL
            AND g.revoked_at IS NULL
            AND p.disabled_at IS NULL
            AND g.permission IN ('write', 'admin')
        )
    `)
    .bind(ingestionId, account, principalId)
    .run();

  return result.meta.changes === 1;
}

export async function cleanupExpiredStaging(
  db: D1Database,
  now = Date.now(),
): Promise<number> {
  if (!Number.isSafeInteger(now) || now < STAGING_RETENTION_MS) {
    return 0;
  }

  const cutoff = now - STAGING_RETENTION_MS;

  const result = await db
    .prepare(`
      DELETE FROM security_snapshot_ingestions
      WHERE id IN (
        SELECT id
        FROM security_snapshot_ingestions
        WHERE expires_at <= ?
          AND COALESCE(published_at, 0) <= ?
        ORDER BY expires_at, id
        LIMIT ?
      )
    `)
    .bind(cutoff, cutoff, STAGING_CLEANUP_BATCH)
    .run();

  return result.meta.changes;
}
