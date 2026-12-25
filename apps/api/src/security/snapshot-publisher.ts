import { validAccountId } from "./account-policy";
import { parseSnapshotPublication } from "./snapshot-publication";

export async function publishPrivateSnapshot(
  db: D1Database,
  principalId: string,
  account: string,
  listId: string,
  input: unknown,
) {
  const parsed = parseSnapshotPublication(input);

  if (
    !parsed ||
    !principalId ||
    !validAccountId(account) ||
    !validAccountId(listId)
  ) {
    return { status: "invalid" as const };
  }

  const publication = crypto.randomUUID();
  const observedAt = Date.now();

  const advance = db
    .prepare(`
      INSERT INTO security_list_snapshots (
        account_id,
        list_id,
        observed_at,
        revision,
        publication_id
      )
      SELECT
        a.account_id,
        a.list_id,
        ?,
        ? + 1,
        ?
      FROM security_account_lists AS a
      JOIN security_account_grants AS g
        ON g.account_id = a.account_id
      JOIN security_principals AS p
        ON p.id = g.principal_id
      WHERE a.account_id = ?
        AND a.list_id = ?
        AND a.revoked_at IS NULL
        AND p.id = ?
        AND p.disabled_at IS NULL
        AND g.revoked_at IS NULL
        AND g.permission IN ('write', 'admin')
        AND COALESCE((
          SELECT revision
          FROM security_list_snapshots
          WHERE account_id = a.account_id
            AND list_id = a.list_id
        ), 0) = ?
      ON CONFLICT(account_id, list_id)
      DO UPDATE SET
        observed_at = excluded.observed_at,
        revision = excluded.revision,
        publication_id = excluded.publication_id
    `)
    .bind(
      observedAt,
      parsed.expectedRevision,
      publication,
      account,
      listId,
      principalId,
      parsed.expectedRevision,
    );

  const remove = db
    .prepare(`
      DELETE FROM security_list_members
      WHERE account_id = ?
        AND list_id = ?
        AND EXISTS (
          SELECT 1
          FROM security_list_snapshots
          WHERE account_id = ?
            AND list_id = ?
            AND publication_id = ?
        )
        AND user_id NOT IN (
          SELECT json_extract(value, '$.id')
          FROM json_each(?)
        )
    `)
    .bind(account, listId, account, listId, publication, parsed.payload);

  const insert = db
    .prepare(`
      INSERT INTO security_list_members (
        account_id,
        list_id,
        user_id,
        profile,
        joined_at
      )
      SELECT
        s.account_id,
        s.list_id,
        json_extract(j.value, '$.id'),
        j.value,
        ?
      FROM security_list_snapshots AS s
      CROSS JOIN json_each(?) AS j
      WHERE s.account_id = ?
        AND s.list_id = ?
        AND s.publication_id = ?
      ON CONFLICT(account_id, list_id, user_id)
      DO UPDATE SET profile = excluded.profile
    `)
    .bind(observedAt, parsed.payload, account, listId, publication);

  const results = await db.batch([advance, remove, insert]);

  if (results[0]?.meta.changes !== 1) {
    return { status: "rejected" as const };
  }

  return {
    status: "published" as const,
    revision: parsed.expectedRevision + 1,
    observedAt,
    count: parsed.count,
  };
}
