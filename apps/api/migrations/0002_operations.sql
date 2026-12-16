CREATE TABLE IF NOT EXISTS list_operations (
  id TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending','running','complete','failed')),
  detail TEXT,
  created_at INTEGER NOT NULL
);
