CREATE TABLE IF NOT EXISTS search_terms (
  term TEXT PRIMARY KEY CHECK(length(term) BETWEEN 1 AND 300),
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
