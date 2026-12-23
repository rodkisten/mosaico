ALTER TABLE capture_delivery_outbox
  ADD COLUMN relay_job_id TEXT;

ALTER TABLE capture_delivery_outbox
  ADD COLUMN relay_status TEXT;

ALTER TABLE capture_delivery_outbox
  ADD COLUMN last_error TEXT;

CREATE INDEX IF NOT EXISTS capture_relay_job_idx
  ON capture_delivery_outbox (relay_job_id)
  WHERE relay_job_id IS NOT NULL;
