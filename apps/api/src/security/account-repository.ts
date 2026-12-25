import {
  permits,
  validAccountId,
  type AccountPermission,
  type AccountPrincipal,
} from "./account-policy";
import { bearerCredential, credentialHash } from "./account-credential";

export async function authenticateCredential(
  db: D1Database,
  authorization: string | undefined,
  now = Date.now(),
): Promise<AccountPrincipal | null> {
  const credential = bearerCredential(authorization);
  if (!credential) return null;

  const hash = await credentialHash(credential);

  return db
    .prepare(`
      SELECT p.id
      FROM security_credentials AS c
      JOIN security_principals AS p
        ON p.id = c.principal_id
      WHERE c.token_hash = ?
        AND c.revoked_at IS NULL
        AND c.created_at <= ?
        AND c.expires_at > ?
        AND p.disabled_at IS NULL
    `)
    .bind(hash, now, now)
    .first<AccountPrincipal>();
}

export async function authorizeAccount(
  db: D1Database,
  principal: AccountPrincipal,
  account: string,
  required: AccountPermission,
): Promise<boolean> {
  if (!principal.id || !validAccountId(account)) {
    return false;
  }

  const grant = await db
    .prepare(`
      SELECT g.permission
      FROM security_account_grants AS g
      JOIN security_principals AS p
        ON p.id = g.principal_id
      WHERE g.principal_id = ?
        AND g.account_id = ?
        AND g.revoked_at IS NULL
        AND p.disabled_at IS NULL
    `)
    .bind(principal.id, account)
    .first<{ permission: string }>();

  return permits(grant?.permission, required);
}

export async function authorizedAccounts(
  db: D1Database,
  principal: AccountPrincipal,
): Promise<string[]> {
  if (!principal.id) return [];

  const result = await db
    .prepare(`
      SELECT g.account_id
      FROM security_account_grants AS g
      JOIN security_principals AS p
        ON p.id = g.principal_id
      WHERE g.principal_id = ?
        AND g.revoked_at IS NULL
        AND p.disabled_at IS NULL
      ORDER BY g.account_id
    `)
    .bind(principal.id)
    .all<{ account_id: string }>();

  return result.results.map((row) => row.account_id);
}
