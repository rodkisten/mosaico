CREATE TABLE IF NOT EXISTS security_snapshot_ingestions (
  id TEXT PRIMARY KEY,
  principal_id TEXT NOT NULL
    REFERENCES security_principals(id),
  account_id TEXT NOT NULL,
  list_id TEXT NOT NULL,
  expected_revision INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  FOREIGN KEY (account_id, list_id)
    REFERENCES security_account_lists(account_id, list_id),
  CHECK (expected_revision >= 0),
  CHECK (expires_at > created_at),
  CHECK (
    status IN (
      'open', 'sealed', 'published', 'cancelled'
    )
  )
);

CREATE INDEX IF NOT EXISTS security_ingestion_expiry
ON security_snapshot_ingestions(status, expires_at);

CREATE INDEX IF NOT EXISTS security_ingestion_account
ON security_snapshot_ingestions(account_id, list_id);

CREATE TABLE IF NOT EXISTS security_snapshot_pages (
  ingestion_id TEXT NOT NULL
    REFERENCES security_snapshot_ingestions(id)
    ON DELETE CASCADE,
  sequence INTEGER NOT NULL,
  cursor TEXT,
  next_cursor TEXT,
  digest TEXT NOT NULL,
  payload TEXT NOT NULL,
  received_at INTEGER NOT NULL,
  PRIMARY KEY (ingestion_id, sequence),
  CHECK (sequence >= 0),
  CHECK (length(digest) = 64),
  CHECK (json_valid(payload)),
  CHECK (json_type(payload) = 'array'),
  CHECK (json_array_length(payload) <= 250),
  CHECK (length(CAST(payload AS BLOB)) <= 131072),
  CHECK (cursor IS NULL OR length(cursor) BETWEEN 1 AND 2048),
  CHECK (
    next_cursor IS NULL
    OR length(next_cursor) BETWEEN 1 AND 2048
  ),
  CHECK (
    cursor IS NULL
    OR next_cursor IS NULL
    OR cursor <> next_cursor
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS security_ingestion_cursor
ON security_snapshot_pages(ingestion_id, cursor)
WHERE cursor IS NOT NULL;
