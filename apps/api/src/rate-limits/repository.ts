import { getCooldownUntil, type RateLimitObservation } from "./headers";

export type BucketKey = {
  accountId: string;
  operation: string;
  scope: string;
};

export type ObservationInput = BucketKey &
  RateLimitObservation & {
    id: string;
    source: "x3" | "prisma";
  };

const insertObservation = `
  INSERT INTO rate_limit_observations (
    id, account_id, operation, scope, source, http_status,
    observed_limit, remaining, reset_at, retry_at, observed_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO NOTHING
`;

const upsertBucket = `
  INSERT INTO rate_limit_buckets (
    account_id, operation, scope, observed_limit, remaining,
    reset_at, cooldown_until, observed_at
  )
  SELECT ?, ?, ?, ?, ?, ?, ?, ?
  WHERE changes() = 1
  ON CONFLICT(account_id, operation, scope) DO UPDATE SET
    observed_limit = COALESCE(
      excluded.observed_limit, rate_limit_buckets.observed_limit
    ),
    remaining = CASE
      WHEN excluded.remaining IS NULL THEN rate_limit_buckets.remaining
      WHEN excluded.reset_at > rate_limit_buckets.reset_at
        AND excluded.observed_at >= rate_limit_buckets.reset_at
        THEN excluded.remaining
      WHEN rate_limit_buckets.remaining IS NULL THEN excluded.remaining
      ELSE MIN(excluded.remaining, rate_limit_buckets.remaining)
    END,
    reset_at = NULLIF(MAX(
      COALESCE(excluded.reset_at, 0),
      COALESCE(rate_limit_buckets.reset_at, 0)
    ), 0),
    cooldown_until = NULLIF(MAX(
      COALESCE(excluded.cooldown_until, 0),
      COALESCE(rate_limit_buckets.cooldown_until, 0)
    ), 0),
    observed_at = excluded.observed_at
  WHERE excluded.observed_at >= rate_limit_buckets.observed_at
    AND (
      excluded.reset_at IS NULL
      OR rate_limit_buckets.reset_at IS NULL
      OR excluded.reset_at >= rate_limit_buckets.reset_at
    )
`;

export async function recordObservation(
  db: D1Database,
  input: ObservationInput,
): Promise<void> {
  const { accountId, operation, scope } = input;
  await db.batch([
    db
      .prepare(insertObservation)
      .bind(
        input.id,
        accountId,
        operation,
        scope,
        input.source,
        input.status,
        input.limit,
        input.remaining,
        input.resetAt,
        input.retryAt,
        input.observedAt,
      ),
    db
      .prepare(upsertBucket)
      .bind(
        accountId,
        operation,
        scope,
        input.limit,
        input.remaining,
        input.resetAt,
        getCooldownUntil(input),
        input.observedAt,
      ),
  ]);
}

export function getBucket(db: D1Database, key: BucketKey) {
  return db
    .prepare(
      "SELECT * FROM rate_limit_buckets WHERE account_id = ? AND operation = ? AND scope = ?",
    )
    .bind(key.accountId, key.operation, key.scope)
    .first();
}

export function listBuckets(db: D1Database, accountId: string) {
  return db
    .prepare(
      "SELECT * FROM rate_limit_buckets WHERE account_id = ? ORDER BY operation, scope",
    )
    .bind(accountId)
    .all();
}

export function listObservations(db: D1Database, key: BucketKey, limit = 100) {
  const size = Number.isFinite(limit)
    ? Math.max(1, Math.min(500, Math.trunc(limit)))
    : 100;
  return db
    .prepare(
      `SELECT * FROM rate_limit_observations
       WHERE account_id = ? AND operation = ? AND scope = ?
       ORDER BY observed_at DESC, id DESC LIMIT ?`,
    )
    .bind(key.accountId, key.operation, key.scope, size)
    .all();
}
