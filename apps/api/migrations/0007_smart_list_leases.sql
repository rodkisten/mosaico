CREATE TABLE IF NOT EXISTS smart_list_leases (
  owner_id TEXT PRIMARY KEY NOT NULL,
  token TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
