import { validAccountId } from "./account-policy";

type StagingProgress = {
  status: "open" | "sealed" | "published" | "cancelled";
  expectedRevision: number;
  publishedRevision: number | null;
  expiresAt: number;
  nextSequence: number;
  nextCursor: string | null;
  terminal: number;
};

export async function readStagingProgress(
  db: D1Database,
  principalId: string,
  account: string,
  ingestionId: string,
) {
  if (!principalId || !validAccountId(account) || !ingestionId) {
    return null;
  }

  return db
    .prepare(`
      SELECT
        i.status,
        i.expected_revision AS expectedRevision,
        i.published_revision AS publishedRevision,
        i.expires_at AS expiresAt,
        COALESCE(pg.sequence + 1, 0) AS nextSequence,
        pg.next_cursor AS nextCursor,
        CASE
          WHEN pg.sequence IS NOT NULL
            AND pg.next_cursor IS NULL
          THEN 1 ELSE 0
        END AS terminal
      FROM security_snapshot_ingestions AS i
      JOIN security_account_lists AS a
        ON a.account_id = i.account_id
        AND a.list_id = i.list_id
      JOIN security_account_grants AS g
        ON g.account_id = i.account_id
        AND g.principal_id = i.principal_id
      JOIN security_principals AS p
        ON p.id = i.principal_id
      LEFT JOIN security_snapshot_pages AS pg
        ON pg.ingestion_id = i.id
        AND pg.sequence = (
          SELECT MAX(sequence)
          FROM security_snapshot_pages
          WHERE ingestion_id = i.id
        )
      WHERE i.id = ?
        AND i.account_id = ?
        AND i.principal_id = ?
        AND a.revoked_at IS NULL
        AND g.revoked_at IS NULL
        AND p.disabled_at IS NULL
        AND g.permission IN ('write', 'admin')
    `)
    .bind(ingestionId, account, principalId)
    .first<StagingProgress>();
}
