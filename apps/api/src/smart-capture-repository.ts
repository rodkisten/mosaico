import {
  mergeCaptureClassification,
  validCaptureClassification,
  type CaptureClassification,
} from "./capture-classification";

export interface CaptureTweetInput {
  tweetId: string;
  destinationId: string;
  authorId?: string;
  classification?: CaptureClassification;
}

export interface CapturePageInput {
  accountId: string;
  sourceId: string;
  leaseToken: string;
  cursor: string | null;
  tweets: readonly CaptureTweetInput[];
  now: number;
  nextRunAt: number;
}

export interface CapturePageResult {
  recorded: number;
  newDeliveries: number;
}

const snowflake = /^\d{1,30}$/;
const sourceName = /^[A-Za-z0-9_:.-]{1,160}$/;
const destinationName = /^[A-Za-z0-9_:@./-]{1,160}$/;

function validCaptureAuthor(authorId: string | undefined): boolean {
  return authorId === undefined || snowflake.test(authorId);
}

function validateCaptureTweet(tweet: CaptureTweetInput): void {
  if (
    !snowflake.test(tweet.tweetId) ||
    !validCaptureAuthor(tweet.authorId) ||
    !validCaptureClassification(tweet.classification) ||
    !destinationName.test(tweet.destinationId)
  ) {
    throw new Error("INVALID_CAPTURE_TWEET");
  }
}

function validate(input: CapturePageInput): void {
  if (
    !snowflake.test(input.accountId) ||
    !sourceName.test(input.sourceId) ||
    !input.leaseToken ||
    input.leaseToken.length > 160 ||
    !Number.isSafeInteger(input.now) ||
    input.now < 0 ||
    !Number.isSafeInteger(input.nextRunAt) ||
    input.nextRunAt < 0 ||
    (input.cursor !== null && input.cursor.length > 4096) ||
    input.tweets.length > 200
  ) {
    throw new Error("INVALID_CAPTURE_PAGE");
  }

  for (const tweet of input.tweets) {
    validateCaptureTweet(tweet);
  }
}

function buildTweetStatements(
  db: D1Database,
  input: CapturePageInput,
  tweet: CaptureTweetInput,
): D1PreparedStatement[] {
  return [
    db
      .prepare(
        `INSERT INTO captured_tweets
             (account_id, tweet_id, first_seen_at,
              last_seen_at, author_id)
           SELECT ?, ?, ?, ?, ?
           WHERE EXISTS (
             SELECT 1 FROM capture_sources
             WHERE account_id = ?
               AND source_id = ?
               AND lease_token = ?
               AND enabled = 1
               AND lease_until > ?
           )
           ON CONFLICT(account_id, tweet_id)
           DO UPDATE SET
             last_seen_at = MAX(
               captured_tweets.last_seen_at,
               excluded.last_seen_at
             ),
             author_id = COALESCE(
               captured_tweets.author_id,
               excluded.author_id
             )`,
      )
      .bind(
        input.accountId,
        tweet.tweetId,
        input.now,
        input.now,
        tweet.authorId ?? null,
        input.accountId,
        input.sourceId,
        input.leaseToken,
        input.now,
      ),
    db
      .prepare(
        `INSERT INTO captured_tweet_origins
             (account_id, tweet_id, source_id,
              first_seen_at, last_seen_at, classification)
           SELECT ?, ?, ?, ?, ?, ?
           WHERE EXISTS (
             SELECT 1 FROM capture_sources
             WHERE account_id = ?
               AND source_id = ?
               AND lease_token = ?
               AND enabled = 1
               AND lease_until > ?
           )
           ON CONFLICT(account_id, tweet_id, source_id)
           DO UPDATE SET
             last_seen_at = MAX(
               captured_tweet_origins.last_seen_at,
               excluded.last_seen_at
             ),
             classification = CASE
               WHEN captured_tweet_origins.classification = 'eligible'
                 OR excluded.classification = 'eligible'
               THEN 'eligible'
               ELSE 'pending'
             END`,
      )
      .bind(
        input.accountId,
        tweet.tweetId,
        input.sourceId,
        input.now,
        input.now,
        tweet.classification ?? "eligible",
        input.accountId,
        input.sourceId,
        input.leaseToken,
        input.now,
      ),
    db
      .prepare(
        `INSERT INTO capture_delivery_outbox
             (account_id, tweet_id, destination_id, state,
              attempts, next_attempt_at, updated_at)
           SELECT ?, ?, ?, 'pending', 0, ?, ?
           WHERE ? = 'eligible'
           AND EXISTS (
             SELECT 1 FROM capture_sources
             WHERE account_id = ?
               AND source_id = ?
               AND lease_token = ?
               AND enabled = 1
               AND lease_until > ?
           )
           ON CONFLICT(account_id, tweet_id, destination_id) DO NOTHING`,
      )
      .bind(
        input.accountId,
        tweet.tweetId,
        tweet.destinationId,
        input.now,
        input.now,
        tweet.classification ?? "eligible",
        input.accountId,
        input.sourceId,
        input.leaseToken,
        input.now,
      ),
  ];
}

function buildCaptureStatements(
  db: D1Database,
  input: CapturePageInput,
  unique: Map<string, CaptureTweetInput>,
): D1PreparedStatement[] {
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE capture_sources
         SET cursor = ?, next_run_at = ?, updated_at = ?
         WHERE account_id = ? AND source_id = ?
           AND lease_token = ?
           AND enabled = 1
           AND lease_until > ?`,
      )
      .bind(
        input.cursor,
        input.nextRunAt,
        input.now,
        input.accountId,
        input.sourceId,
        input.leaseToken,
        input.now,
      ),
  ];

  for (const tweet of unique.values()) {
    statements.push(...buildTweetStatements(db, input, tweet));
  }

  statements.push(
    db
      .prepare(
        "UPDATE capture_sources SET lease_token = NULL, lease_until = NULL " +
          "WHERE account_id = ? AND source_id = ? AND lease_token = ? " +
          "AND enabled = 1 AND lease_until > ?",
      )
      .bind(input.accountId, input.sourceId, input.leaseToken, input.now),
  );

  return statements;
}

/**
 * Commit a page and its cursor in one D1 batch. The lease fence prevents
 * an expired Prisma worker from saving a stale page.
 *
 * DestinationId must be the canonical Relay channel, resolved BEFORE ingest.
 * No upstream GraphQL payloads or secrets are persisted here.
 */
export async function ingestCapturePage(
  db: D1Database,
  input: CapturePageInput,
): Promise<CapturePageResult> {
  validate(input);

  const source = await db
    .prepare(
      `SELECT lease_token, lease_until, enabled
       FROM capture_sources WHERE account_id = ? AND source_id = ?`,
    )
    .bind(input.accountId, input.sourceId)
    .first<{
      lease_token: string | null;
      lease_until: number | null;
      enabled: number;
    }>();

  if (
    source?.enabled !== 1 ||
    source.lease_token !== input.leaseToken ||
    (source.lease_until ?? 0) <= input.now
  ) {
    throw new Error("CAPTURE_LEASE_LOST");
  }

  const unique = new Map<string, CaptureTweetInput>();
  for (const tweet of input.tweets) {
    const key = `${tweet.tweetId}:\0${tweet.destinationId}`;
    const previous = unique.get(key);
    unique.set(key, {
      ...tweet,
      authorId: previous?.authorId ?? tweet.authorId,
      classification: previous
        ? mergeCaptureClassification(
            previous.classification,
            tweet.classification,
          )
        : (tweet.classification ?? "eligible"),
    });
  }

  const statements = buildCaptureStatements(db, input, unique);

  const results = await db.batch(statements);
  if (results[0]?.meta.changes !== 1 || results.at(-1)?.meta.changes !== 1) {
    throw new Error("CAPTURE_LEASE_LOST");
  }

  return {
    recorded: unique.size,
    newDeliveries: results
      .filter((_, index) => index > 0 && index % 3 === 0)
      .reduce((sum, result) => sum + (result.meta.changes ?? 0), 0),
  };
}
