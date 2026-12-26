ALTER TABLE security_snapshot_ingestions
ADD COLUMN credential_id TEXT
REFERENCES security_credentials(id);

CREATE INDEX IF NOT EXISTS security_ingestion_credential
ON security_snapshot_ingestions(credential_id);

CREATE TRIGGER IF NOT EXISTS security_ingestion_credential_binding
BEFORE INSERT ON security_snapshot_ingestions
WHEN NEW.credential_id IS NOT NULL
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1
    FROM security_credentials AS c
    JOIN security_principals AS p
      ON p.id = c.principal_id
    WHERE c.id = NEW.credential_id
      AND c.principal_id = NEW.principal_id
      AND c.revoked_at IS NULL
      AND c.created_at <= NEW.created_at
      AND c.expires_at > NEW.created_at
      AND p.disabled_at IS NULL
  ) THEN RAISE(ABORT, 'INVALID_STAGING_CREDENTIAL') END;
END;

CREATE TRIGGER IF NOT EXISTS security_ingestion_identity_immutable
BEFORE UPDATE OF credential_id, principal_id,
  account_id, list_id, expected_revision
ON security_snapshot_ingestions
WHEN NEW.credential_id IS NOT OLD.credential_id
  OR NEW.principal_id IS NOT OLD.principal_id
  OR NEW.account_id IS NOT OLD.account_id
  OR NEW.list_id IS NOT OLD.list_id
  OR NEW.expected_revision IS NOT OLD.expected_revision
BEGIN
  SELECT RAISE(ABORT, 'IMMUTABLE_STAGING_IDENTITY');
END;

CREATE TRIGGER IF NOT EXISTS security_staging_credential_page
BEFORE INSERT ON security_snapshot_pages
WHEN EXISTS (
  SELECT 1
  FROM security_snapshot_ingestions AS i
  WHERE i.id = NEW.ingestion_id
    AND i.credential_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM security_credentials AS c
      JOIN security_principals AS p
        ON p.id = c.principal_id
      WHERE c.id = i.credential_id
        AND c.principal_id = i.principal_id
        AND c.revoked_at IS NULL
        AND c.created_at <= NEW.received_at
        AND c.expires_at > NEW.received_at
        AND p.disabled_at IS NULL
    )
)
BEGIN
  SELECT RAISE(ABORT, 'STAGING_CREDENTIAL_INACTIVE');
END;

CREATE TRIGGER IF NOT EXISTS security_staging_credential_publish
BEFORE UPDATE OF status ON security_snapshot_ingestions
WHEN NEW.status = 'published'
  AND OLD.status IS NOT 'published'
  AND OLD.credential_id IS NOT NULL
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1
    FROM security_credentials AS c
    JOIN security_principals AS p
      ON p.id = c.principal_id
    WHERE c.id = OLD.credential_id
      AND c.principal_id = OLD.principal_id
      AND c.revoked_at IS NULL
      AND c.created_at <= NEW.published_at
      AND c.expires_at > NEW.published_at
      AND p.disabled_at IS NULL
  ) THEN RAISE(ABORT, 'STAGING_CREDENTIAL_INACTIVE') END;
END;
