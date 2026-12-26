import { validAccountId } from "./account-policy";
import type { CredentialIdentity } from "./credential-identity";

export async function hasCredentialStagingAccess(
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
      SELECT i.id
      FROM security_snapshot_ingestions AS i
      JOIN security_credentials AS c
        ON c.id = i.credential_id
        AND c.principal_id = i.principal_id
      JOIN security_principals AS p
        ON p.id = i.principal_id
      JOIN security_account_grants AS g
        ON g.principal_id = i.principal_id
        AND g.account_id = i.account_id
      JOIN security_account_lists AS a
        ON a.account_id = i.account_id
        AND a.list_id = i.list_id
      WHERE i.id = ?
        AND i.account_id = ?
        AND i.principal_id = ?
        AND i.credential_id = ?
        AND c.revoked_at IS NULL
        AND c.created_at <= ?
        AND c.expires_at > ?
        AND p.disabled_at IS NULL
        AND g.revoked_at IS NULL
        AND a.revoked_at IS NULL
        AND g.permission IN ('write', 'admin')
    `)
    .bind(ingestionId, account, identity.id, identity.credentialId, now, now)
    .first<{ id: string }>();

  return result !== null;
}
