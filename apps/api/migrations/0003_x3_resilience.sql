ALTER TABLE lists ADD COLUMN image_url TEXT;
ALTER TABLE lists ADD COLUMN owner_profile TEXT;
ALTER TABLE lists ADD COLUMN following INTEGER;
ALTER TABLE lists ADD COLUMN pinned INTEGER;
ALTER TABLE refreshes ADD COLUMN error TEXT;
CREATE TABLE refresh_pages (
  refresh_id TEXT NOT NULL REFERENCES refreshes(id),
  cursor_key TEXT NOT NULL,
  digest TEXT NOT NULL,
  PRIMARY KEY(refresh_id,cursor_key)
);
ALTER TABLE list_operations ADD COLUMN lease_token TEXT;
ALTER TABLE list_operations ADD COLUMN lease_until INTEGER;
ALTER TABLE list_operations ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE list_operations ADD COLUMN updated_at INTEGER;
CREATE TABLE operation_members (
  operation_id TEXT NOT NULL REFERENCES list_operations(id),
  user_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','complete','failed')),
  detail TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY(operation_id,user_id)
);
CREATE INDEX operation_queue ON list_operations(status,lease_until,created_at);
CREATE INDEX member_user ON members(user_id,list_id);
CREATE INDEX history_list ON member_history(list_id,id);
CREATE INDEX refresh_history ON refreshes(list_id,created_at);
