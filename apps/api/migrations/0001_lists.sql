CREATE TABLE IF NOT EXISTS lists (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL,
  refreshed_at INTEGER
);
CREATE TABLE IF NOT EXISTS members (
  list_id TEXT NOT NULL REFERENCES lists(id),
  user_id TEXT NOT NULL,
  profile TEXT NOT NULL,
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (list_id, user_id)
);
CREATE TABLE IF NOT EXISTS refreshes (
  id TEXT PRIMARY KEY,
  list_id TEXT NOT NULL REFERENCES lists(id),
  status TEXT NOT NULL CHECK(status IN ('pending','running','complete','failed')),
  cursor TEXT,
  page_count INTEGER NOT NULL DEFAULT 0,
  terminal INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS active_refresh ON refreshes(list_id) WHERE status IN ('pending','running');
CREATE TABLE IF NOT EXISTS refresh_members (
  refresh_id TEXT NOT NULL REFERENCES refreshes(id),
  user_id TEXT NOT NULL,
  profile TEXT NOT NULL,
  PRIMARY KEY (refresh_id,user_id)
);
CREATE TABLE IF NOT EXISTS member_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  list_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  action TEXT NOT NULL,
  occurred_at INTEGER NOT NULL
);
