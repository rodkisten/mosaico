CREATE TABLE IF NOT EXISTS security_account_lists (
  account_id TEXT NOT NULL,
  list_id TEXT NOT NULL REFERENCES lists(id),
  created_at INTEGER NOT NULL,
  revoked_at INTEGER,
  following INTEGER,
  pinned INTEGER,
  PRIMARY KEY (account_id, list_id),
  CHECK (
    length(account_id) BETWEEN 1 AND 30
    AND account_id NOT GLOB '*[^0-9]*'
  ),
  CHECK (following IS NULL OR following IN (0, 1)),
  CHECK (pinned IS NULL OR pinned IN (0, 1))
);

CREATE INDEX IF NOT EXISTS security_account_lists_reverse
ON security_account_lists(list_id, account_id);

CREATE TABLE IF NOT EXISTS security_operation_accounts (
  operation_id TEXT PRIMARY KEY
    REFERENCES list_operations(id),
  account_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  CHECK (
    length(account_id) BETWEEN 1 AND 30
    AND account_id NOT GLOB '*[^0-9]*'
  )
);

CREATE INDEX IF NOT EXISTS security_operations_by_account
ON security_operation_accounts(account_id);

CREATE TABLE IF NOT EXISTS security_refresh_accounts (
  refresh_id TEXT PRIMARY KEY
    REFERENCES refreshes(id),
  account_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  CHECK (
    length(account_id) BETWEEN 1 AND 30
    AND account_id NOT GLOB '*[^0-9]*'
  )
);

CREATE INDEX IF NOT EXISTS security_refreshes_by_account
ON security_refresh_accounts(account_id);
