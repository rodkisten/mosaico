import { validAccountId } from "./account-policy";
import type { CredentialIdentity } from "./credential-identity";

export async function cancelCredentialStagingSession(
  db: D1Database,
  identity: CredentialIdentity,
  account: string,
  ingestionId: string,
): Promise<boolean> {
  if (
    !identity.id ||
    !identity.credentialId ||
    !validAccountId(account) ||
    !ingestionId
  ) {
    return false;
  }

  const now = Date.now();
  const result = await db
    .prepare(`
      UPDATE security_snapshot_ingestions
      SET status = 'cancelled'
      WHERE id = ?
        AND account_id = ?
        AND principal_id = ?
        AND credential_id = ?
        AND EXISTS (
          SELECT 1
          FROM security_credentials AS c
          WHERE c.id =
            security_snapshot_ingestions.credential_id
            AND c.principal_id =
              security_snapshot_ingestions.principal_id
            AND c.revoked_at IS NULL
            AND c.created_at <= ?
            AND c.expires_at > ?
        )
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
    .bind(ingestionId, account, identity.id, identity.credentialId, now, now)
    .run();

  return result.meta.changes === 1;
}
