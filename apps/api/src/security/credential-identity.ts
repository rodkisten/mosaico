import { bearerCredential, credentialHash } from "./account-credential";
import type { AccountPrincipal } from "./account-policy";

export interface CredentialIdentity extends AccountPrincipal {
  credentialId: string;
}

export async function authenticateCredentialIdentity(
  db: D1Database,
  authorization: string | undefined,
  now = Date.now(),
): Promise<CredentialIdentity | null> {
  const credential = bearerCredential(authorization);

  if (!credential) return null;

  const hash = await credentialHash(credential);

  return db
    .prepare(`
      SELECT
        p.id,
        c.id AS credentialId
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
    .first<CredentialIdentity>();
}

export async function credentialIdentityIsActive(
  db: D1Database,
  identity: CredentialIdentity,
  now = Date.now(),
): Promise<boolean> {
  if (!identity.id || !identity.credentialId) {
    return false;
  }

  const row = await db
    .prepare(`
      SELECT c.id
      FROM security_credentials AS c
      JOIN security_principals AS p
        ON p.id = c.principal_id
      WHERE c.id = ?
        AND c.principal_id = ?
        AND c.revoked_at IS NULL
        AND c.created_at <= ?
        AND c.expires_at > ?
        AND p.disabled_at IS NULL
    `)
    .bind(identity.credentialId, identity.id, now, now)
    .first<{ id: string }>();

  return row !== null;
}
