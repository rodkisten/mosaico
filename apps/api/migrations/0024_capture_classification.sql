ALTER TABLE captured_tweet_origins
ADD COLUMN classification TEXT NOT NULL
DEFAULT 'eligible'
CHECK (classification IN ('eligible', 'pending'));

CREATE INDEX IF NOT EXISTS capture_origin_classification
ON captured_tweet_origins (
  account_id, source_id, classification
);
