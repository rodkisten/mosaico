ALTER TABLE list_operations ADD COLUMN account_id TEXT;
ALTER TABLE list_operations ADD COLUMN provider TEXT CHECK(provider IN ('x3','prisma'));
ALTER TABLE list_operations ADD COLUMN retry_at INTEGER;

UPDATE list_operations
SET account_id=(
  SELECT s.owner_id FROM lists s
  JOIN lists d ON d.owner_id=s.owner_id
  WHERE s.id=json_extract(list_operations.payload,'$.sourceListId')
    AND d.id=json_extract(list_operations.payload,'$.targetListId')
);

CREATE TABLE operation_cooldowns (
  account_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('read','add','remove')),
  until_at INTEGER NOT NULL,
  PRIMARY KEY(account_id,action)
);
CREATE INDEX operation_account_ready
  ON list_operations(account_id,status,retry_at,lease_until);
