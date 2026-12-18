CREATE TABLE IF NOT EXISTS search_queries (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 160),
  query TEXT NOT NULL CHECK(length(query) BETWEEN 1 AND 8000),
  preferences TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(preferences)),
  pinned INTEGER NOT NULL DEFAULT 0 CHECK(pinned IN (0, 1)),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS search_queries_order ON search_queries(pinned DESC, updated_at DESC);

CREATE TABLE IF NOT EXISTS search_history (
  id TEXT PRIMARY KEY,
  query TEXT NOT NULL CHECK(length(query) BETWEEN 1 AND 8000),
  sort TEXT NOT NULL CHECK(sort IN ('live', 'top')),
  last_used_at INTEGER NOT NULL DEFAULT (unixepoch()),
  use_count INTEGER NOT NULL DEFAULT 1 CHECK(use_count > 0),
  UNIQUE(query, sort)
);
CREATE INDEX IF NOT EXISTS search_history_recent ON search_history(last_used_at DESC);

CREATE TABLE IF NOT EXISTS search_favorites (
  kind TEXT NOT NULL CHECK(kind IN ('user', 'hashtag', 'list')),
  value TEXT NOT NULL CHECK(length(value) BETWEEN 1 AND 300),
  label TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY(kind, value)
);

CREATE TABLE IF NOT EXISTS search_drafts (
  id TEXT PRIMARY KEY,
  query TEXT NOT NULL CHECK(length(query) <= 8000),
  preferences TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(preferences)),
  revision INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
