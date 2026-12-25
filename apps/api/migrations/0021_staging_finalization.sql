ALTER TABLE security_snapshot_ingestions
ADD COLUMN published_revision INTEGER;

ALTER TABLE security_snapshot_ingestions
ADD COLUMN published_at INTEGER;

ALTER TABLE security_snapshot_ingestions
ADD COLUMN publication_id TEXT;
