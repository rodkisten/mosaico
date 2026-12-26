import type { CredentialIdentity } from "./credential-identity";
import { validAccountId } from "./account-policy";

export async function finalizeCredentialStagingSession(
  db: D1Database,
  identity: CredentialIdentity,
  account: string,
  ingestionId: string,
) {
  if (
    !identity.id ||
    !identity.credentialId ||
    !validAccountId(account) ||
    !ingestionId
  ) {
    return { status: "invalid" as const };
  }

  const now = Date.now();
  const publication = crypto.randomUUID();

  const advance = db
    .prepare(`
      INSERT INTO security_list_snapshots (
        account_id, list_id, observed_at,
        revision, publication_id
      )
      SELECT
        i.account_id,
        i.list_id,
        ?,
        i.expected_revision + 1,
        ?
      FROM security_snapshot_ingestions AS i
      JOIN security_account_lists AS a
        ON a.account_id = i.account_id
        AND a.list_id = i.list_id
      JOIN security_account_grants AS g
        ON g.account_id = i.account_id
        AND g.principal_id = i.principal_id
      JOIN security_principals AS p
        ON p.id = i.principal_id
      WHERE i.id = ?
        AND i.account_id = ?
        AND i.principal_id = ?
        AND i.credential_id = ?
        AND EXISTS (
          SELECT 1
          FROM security_credentials AS credential
          WHERE credential.id = i.credential_id
            AND credential.principal_id = i.principal_id
            AND credential.revoked_at IS NULL
            AND credential.created_at <= ?
            AND credential.expires_at > ?
        )

        AND i.status = 'open'
        AND i.expires_at > ?
        AND a.revoked_at IS NULL
        AND g.revoked_at IS NULL
        AND p.disabled_at IS NULL
        AND g.permission IN ('write', 'admin')
        AND EXISTS (
          SELECT 1
          FROM security_snapshot_pages AS pg
          WHERE pg.ingestion_id = i.id
            AND pg.next_cursor IS NULL
            AND pg.sequence = (
              SELECT MAX(sequence)
              FROM security_snapshot_pages
              WHERE ingestion_id = i.id
            )
        )
        AND (
          SELECT COUNT(*)
          FROM security_snapshot_pages
          WHERE ingestion_id = i.id
        ) = (
          SELECT MAX(sequence) + 1
          FROM security_snapshot_pages
          WHERE ingestion_id = i.id
        )
        AND COALESCE((
          SELECT revision
          FROM security_list_snapshots
          WHERE account_id = i.account_id
            AND list_id = i.list_id
        ), 0) = i.expected_revision
      ON CONFLICT(account_id, list_id)
      DO UPDATE SET
        observed_at = excluded.observed_at,
        revision = excluded.revision,
        publication_id = excluded.publication_id
    `)
    .bind(
      now,
      publication,
      ingestionId,
      account,
      identity.id,
      identity.credentialId,
      now,
      now,
      now,
    );

  const remove = db
    .prepare(`
      DELETE FROM security_list_members
      WHERE account_id = ?
        AND EXISTS (
          SELECT 1
          FROM security_snapshot_ingestions AS i
          JOIN security_list_snapshots AS s
            ON s.account_id = i.account_id
            AND s.list_id = i.list_id
          WHERE i.id = ?
            AND i.account_id =
              security_list_members.account_id
            AND i.list_id =
              security_list_members.list_id
            AND s.publication_id = ?
        )
        AND user_id NOT IN (
          SELECT json_extract(j.value, '$.id')
          FROM security_snapshot_pages AS pg
          CROSS JOIN json_each(pg.payload) AS j
          WHERE pg.ingestion_id = ?
        )
    `)
    .bind(account, ingestionId, publication, ingestionId);

  const insert = db
    .prepare(`
      WITH ranked AS (
        SELECT
          json_extract(j.value, '$.id') AS user_id,
          j.value AS profile,
          ROW_NUMBER() OVER (
            PARTITION BY json_extract(j.value, '$.id')
            ORDER BY
              pg.sequence DESC,
              CAST(j.key AS INTEGER) DESC
          ) AS rank
        FROM security_snapshot_pages AS pg
        CROSS JOIN json_each(pg.payload) AS j
        WHERE pg.ingestion_id = ?
      )
      INSERT INTO security_list_members (
        account_id, list_id, user_id,
        profile, joined_at
      )
      SELECT
        s.account_id,
        s.list_id,
        r.user_id,
        r.profile,
        ?
      FROM security_snapshot_ingestions AS i
      JOIN security_list_snapshots AS s
        ON s.account_id = i.account_id
        AND s.list_id = i.list_id
      CROSS JOIN ranked AS r
      WHERE i.id = ?
        AND i.account_id = ?
        AND s.publication_id = ?
        AND r.rank = 1
      ON CONFLICT(account_id, list_id, user_id)
      DO UPDATE SET profile = excluded.profile
    `)
    .bind(ingestionId, now, ingestionId, account, publication);

  const complete = db
    .prepare(`
      UPDATE security_snapshot_ingestions
      SET
        status = 'published',
        published_revision = expected_revision + 1,
        published_at = ?,
        publication_id = ?
      WHERE id = ?
        AND account_id = ?
        AND principal_id = ?
        AND credential_id = ?
        AND status = 'open'
        AND EXISTS (
          SELECT 1
          FROM security_list_snapshots AS s
          WHERE s.account_id =
            security_snapshot_ingestions.account_id
            AND s.list_id =
              security_snapshot_ingestions.list_id
            AND s.publication_id = ?
        )
    `)
    .bind(
      now,
      publication,
      ingestionId,
      account,
      identity.id,
      identity.credentialId,
      publication,
    );

  const results = await db.batch([advance, remove, insert, complete]);

  if (results[0]?.meta.changes !== 1 || results[3]?.meta.changes !== 1) {
    return { status: "rejected" as const };
  }

  return {
    status: "published" as const,
    publicationId: publication,
    observedAt: now,
  };
}
