CREATE INDEX IF NOT EXISTS security_ingestion_principal
ON security_snapshot_ingestions(
  principal_id, status, expires_at
);

CREATE INDEX IF NOT EXISTS security_ingestion_account_active
ON security_snapshot_ingestions(
  account_id, status, expires_at
);

CREATE TRIGGER IF NOT EXISTS security_ingestion_quota
BEFORE INSERT ON security_snapshot_ingestions
WHEN NEW.status = 'open'
BEGIN
  SELECT CASE WHEN (
    SELECT COUNT(*)
    FROM security_snapshot_ingestions
    WHERE account_id = NEW.account_id
      AND status IN ('open', 'sealed')
      AND expires_at > NEW.created_at
  ) >= 4 THEN RAISE(ABORT, 'ACCOUNT_STAGING_QUOTA') END;

  SELECT CASE WHEN (
    SELECT COUNT(*)
    FROM security_snapshot_ingestions
    WHERE principal_id = NEW.principal_id
      AND status IN ('open', 'sealed')
      AND expires_at > NEW.created_at
  ) >= 8 THEN RAISE(ABORT, 'PRINCIPAL_STAGING_QUOTA') END;
END;

CREATE TRIGGER IF NOT EXISTS security_staging_byte_quota
BEFORE INSERT ON security_snapshot_pages
WHEN NOT EXISTS (
  SELECT 1
  FROM security_snapshot_pages
  WHERE ingestion_id = NEW.ingestion_id
    AND sequence = NEW.sequence
)
BEGIN
  SELECT CASE WHEN (
    SELECT COALESCE(
      SUM(length(CAST(payload AS BLOB))), 0
    )
    FROM security_snapshot_pages
    WHERE ingestion_id = NEW.ingestion_id
  ) + length(CAST(NEW.payload AS BLOB)) > 16777216
  THEN RAISE(ABORT, 'STAGING_BYTE_QUOTA') END;
END;
