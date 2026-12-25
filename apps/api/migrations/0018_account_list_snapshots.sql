CREATE TABLE IF NOT EXISTS security_list_snapshots (
  account_id TEXT NOT NULL,
  list_id TEXT NOT NULL,
  observed_at INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (account_id, list_id),
  FOREIGN KEY (account_id, list_id)
    REFERENCES security_account_lists(account_id, list_id),
  CHECK (revision >= 1),
  CHECK (observed_at >= 0)
);

CREATE TABLE IF NOT EXISTS security_list_members (
  account_id TEXT NOT NULL,
  list_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  profile TEXT NOT NULL CHECK (json_valid(profile)),
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, list_id, user_id),
  FOREIGN KEY (account_id, list_id)
    REFERENCES security_list_snapshots(account_id, list_id),
  CHECK (
    length(user_id) BETWEEN 1 AND 30
    AND user_id NOT GLOB '*[^0-9]*'
  )
);

CREATE INDEX IF NOT EXISTS security_members_by_account
ON security_list_members(account_id, user_id, list_id);
