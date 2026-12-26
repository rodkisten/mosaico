import type { CredentialIdentity } from "./credential-identity";
import { validAccountId } from "./account-policy";
import { parseStagingPage, stagingPageDigest } from "./snapshot-staging";

export async function appendCredentialStagingPage(
  db: D1Database,
  identity: CredentialIdentity,
  account: string,
  ingestionId: string,
  input: unknown,
) {
  const page = parseStagingPage(input);

  if (
    !page ||
    !identity.id ||
    !identity.credentialId ||
    !validAccountId(account) ||
    !ingestionId
  ) {
    return { status: "invalid" as const };
  }

  const digest = await stagingPageDigest(page);
  const now = Date.now();

  const result = await db
    .prepare(`
      INSERT INTO security_snapshot_pages (
        ingestion_id, sequence, cursor, next_cursor,
        digest, payload, received_at
      )
      SELECT i.id, ?, ?, ?, ?, ?, ?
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
        AND (
          (
            ? = 0
            AND NOT EXISTS (
              SELECT 1 FROM security_snapshot_pages
              WHERE ingestion_id = i.id
            )
          )
          OR EXISTS (
            SELECT 1 FROM security_snapshot_pages
            WHERE ingestion_id = i.id
              AND sequence = ? - 1
              AND next_cursor IS NOT NULL
              AND next_cursor = ?
          )
        )
        AND NOT EXISTS (
          SELECT 1 FROM security_snapshot_pages
          WHERE ingestion_id = i.id
            AND cursor = ?
        )
      ON CONFLICT DO NOTHING
    `)
    .bind(
      page.sequence,
      page.cursor,
      page.nextCursor,
      digest,
      page.payload,
      now,
      ingestionId,
      account,
      identity.id,
      identity.credentialId,
      now,
      now,
      now,
      page.sequence,
      page.sequence,
      page.cursor,
      page.nextCursor,
    )
    .run();

  if (result.meta.changes === 1) {
    return { status: "accepted" as const };
  }

  const existing = await db
    .prepare(`
      SELECT pg.digest
      FROM security_snapshot_pages AS pg
      JOIN security_snapshot_ingestions AS i
        ON i.id = pg.ingestion_id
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

        AND pg.sequence = ?
        AND i.status = 'open'
        AND i.expires_at > ?
        AND a.revoked_at IS NULL
        AND g.revoked_at IS NULL
        AND p.disabled_at IS NULL
        AND g.permission IN ('write', 'admin')
    `)
    .bind(
      ingestionId,
      account,
      identity.id,
      identity.credentialId,
      now,
      now,
      page.sequence,
      now,
    )
    .first<{ digest: string }>();

  return {
    status:
      existing?.digest === digest
        ? ("duplicate" as const)
        : ("rejected" as const),
  };
}
