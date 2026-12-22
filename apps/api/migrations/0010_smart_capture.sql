CREATE TABLE IF NOT EXISTS capture_sources (
  account_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('likes', 'bookmarks', 'list')),
  list_id TEXT,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  interval_seconds INTEGER NOT NULL DEFAULT 900 CHECK (interval_seconds >= 60),
  filters_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(filters_json)),
  cursor TEXT,
  next_run_at INTEGER,
  lease_token TEXT,
  lease_until INTEGER,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, source_id),
  CHECK ((kind = 'list' AND list_id IS NOT NULL) OR
    (kind != 'list' AND list_id IS NULL))
);

CREATE TABLE IF NOT EXISTS captured_tweets (
  account_id TEXT NOT NULL,
  tweet_id TEXT NOT NULL,
  first_seen_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, tweet_id)
);

CREATE TABLE IF NOT EXISTS captured_tweet_origins (
  account_id TEXT NOT NULL,
  tweet_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  first_seen_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, tweet_id, source_id),
  FOREIGN KEY (account_id, tweet_id)
    REFERENCES captured_tweets (account_id, tweet_id) ON DELETE CASCADE,
  FOREIGN KEY (account_id, source_id)
    REFERENCES capture_sources (account_id, source_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS capture_delivery_outbox (
  account_id TEXT NOT NULL,
  tweet_id TEXT NOT NULL,
  destination_id TEXT NOT NULL CHECK (length(destination_id) > 0),
  state TEXT NOT NULL DEFAULT 'pending'
    CHECK (state IN ('pending', 'sending', 'sent', 'failed', 'uncertain')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at INTEGER NOT NULL,
  lease_token TEXT,
  lease_until INTEGER,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, tweet_id, destination_id),
  FOREIGN KEY (account_id, tweet_id)
    REFERENCES captured_tweets (account_id, tweet_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS capture_sources_due
  ON capture_sources (enabled, next_run_at, lease_until);

CREATE INDEX IF NOT EXISTS capture_delivery_due
  ON capture_delivery_outbox (state, next_attempt_at, lease_until);
