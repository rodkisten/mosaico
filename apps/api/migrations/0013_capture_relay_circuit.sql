CREATE TABLE IF NOT EXISTS capture_relay_circuit (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  state TEXT NOT NULL DEFAULT 'closed'
    CHECK (state IN ('closed', 'open', 'half-open')),
  consecutive_failures INTEGER NOT NULL DEFAULT 0
    CHECK (consecutive_failures >= 0),
  open_until INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  lease_token TEXT,
  lease_until INTEGER,
  updated_at INTEGER NOT NULL DEFAULT 0,
  CHECK (
    (lease_token IS NULL AND lease_until IS NULL)
    OR
    (lease_token IS NOT NULL AND lease_until IS NOT NULL)
  )
);

INSERT OR IGNORE INTO capture_relay_circuit (id)
VALUES (1);
