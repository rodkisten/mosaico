-- Abort the page batch if a stale lease tries to advance a cursor.
CREATE TRIGGER IF NOT EXISTS capture_sources_lease_fence
BEFORE UPDATE OF cursor ON capture_sources
WHEN NEW.lease_token IS NULL
  OR NEW.lease_token != OLD.lease_token
  OR NEW.enabled != 1
  OR OLD.lease_until IS NULL
  OR OLD.lease_until <= NEW.updated_at
BEGIN
  SELECT RAISE(ABORT, 'CAPTURE_LEASE_LOST');
END;
