CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  account_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT 'unknown',
  observed_limit INTEGER CHECK (observed_limit >= 0),
  remaining INTEGER CHECK (remaining >= 0),
  reset_at INTEGER,
  cooldown_until INTEGER,
  observed_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, operation, scope)
);

CREATE TABLE IF NOT EXISTS rate_limit_observations (
  id TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT 'unknown',
  source TEXT NOT NULL CHECK (source IN ('x3', 'prisma')),
  http_status INTEGER NOT NULL CHECK (http_status BETWEEN 100 AND 599),
  observed_limit INTEGER CHECK (observed_limit >= 0),
  remaining INTEGER CHECK (remaining >= 0),
  reset_at INTEGER,
  retry_at INTEGER,
  observed_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS rate_limit_observations_lookup
  ON rate_limit_observations (
    account_id, operation, scope, observed_at DESC
  );

CREATE INDEX IF NOT EXISTS rate_limit_observations_retention
  ON rate_limit_observations (observed_at);

CREATE INDEX IF NOT EXISTS rate_limit_buckets_cooldown
  ON rate_limit_buckets (cooldown_until);
