ALTER TABLE capture_delivery_outbox
ADD COLUMN transport_failures INTEGER NOT NULL DEFAULT 0
CHECK (transport_failures >= 0);
