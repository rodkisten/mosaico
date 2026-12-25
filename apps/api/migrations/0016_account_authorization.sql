CREATE TABLE IF NOT EXISTS security_principals (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  disabled_at INTEGER,
  UNIQUE (provider, subject),
  CHECK (provider IN ('access', 'credential'))
);

CREATE TABLE IF NOT EXISTS security_credentials (
  id TEXT PRIMARY KEY,
  principal_id TEXT NOT NULL
    REFERENCES security_principals(id),
  token_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  CHECK (length(token_hash) = 64),
  CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS
  security_credentials_principal_idx
ON security_credentials(principal_id);

CREATE TABLE IF NOT EXISTS security_account_grants (
  principal_id TEXT NOT NULL
    REFERENCES security_principals(id),
  account_id TEXT NOT NULL,
  permission TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  revoked_at INTEGER,
  PRIMARY KEY (principal_id, account_id),
  CHECK (
    length(account_id) BETWEEN 1 AND 30
    AND account_id NOT GLOB '*[^0-9]*'
  ),
  CHECK (permission IN ('read', 'write', 'admin'))
);

CREATE INDEX IF NOT EXISTS
  security_account_grants_account_idx
ON security_account_grants(account_id);
