-- Preserve historical captures with unknown author identity.
ALTER TABLE captured_tweets
  ADD COLUMN author_id TEXT
  CHECK (
    author_id IS NULL OR (
      length(author_id) BETWEEN 1 AND 30
      AND author_id NOT GLOB '*[^0-9]*'
    )
  );

CREATE INDEX IF NOT EXISTS captured_tweets_author_idx
  ON captured_tweets (account_id, author_id, tweet_id)
  WHERE author_id IS NOT NULL;
