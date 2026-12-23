export interface CaptureRelayJob {
  account_id: string;
  tweet_id: string;
  destination_id: string;
  relay_job_id: string | null;
  relay_status: string | null;
  lease_token: string;
  attempts: number;
  transport_failures?: number;
}

export type RelayStatus =
  | "queued"
  | "processing"
  | "retry"
  | "sent"
  | "uncertain"
  | "failed"
  | "cancelled";

export function captureState(status: RelayStatus) {
  switch (status) {
    case "sent":
      return "sent";
    case "uncertain":
      return "uncertain";
    case "failed":
    case "cancelled":
      return "failed";
    default:
      return "sending";
  }
}

export async function claimCaptureDelivery(
  db: D1Database,
  now = Date.now(),
): Promise<CaptureRelayJob | null> {
  const token = crypto.randomUUID();

  return db
    .prepare(`
      UPDATE capture_delivery_outbox
      SET state = 'sending',
          lease_token = ?1,
          lease_until = ?2,
          attempts = attempts + 1,
          updated_at = ?3
      WHERE rowid = (
        SELECT rowid
        FROM capture_delivery_outbox
        WHERE state IN ('pending', 'sending')
          AND next_attempt_at <= ?3
          AND (
            lease_until IS NULL
            OR lease_until <= ?3
          )
        ORDER BY next_attempt_at, rowid
        LIMIT 1
      )
      RETURNING *
    `)
    .bind(token, now + 60_000, now)
    .first<CaptureRelayJob>();
}

export async function finishCaptureDelivery(
  db: D1Database,
  job: CaptureRelayJob,
  relayJobId: string,
  status: RelayStatus,
  now = Date.now(),
): Promise<boolean> {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      relayJobId,
    )
  ) {
    throw Error("INVALID_RELAY_JOB");
  }

  const result = await db
    .prepare(`
      UPDATE capture_delivery_outbox
      SET state = ?1,
          relay_job_id = ?2,
          relay_status = ?3,
          next_attempt_at = ?4,
          updated_at = ?5,
          lease_token = NULL,
          lease_until = NULL,
          last_error = NULL,
          transport_failures = 0
      WHERE account_id = ?6
        AND tweet_id = ?7
        AND destination_id = ?8
        AND lease_token = ?9
        AND lease_until > ?5
        AND state = 'sending'
        AND (
          relay_job_id IS NULL
          OR relay_job_id = ?2
        )
    `)
    .bind(
      captureState(status),
      relayJobId,
      status,
      now + 30_000,
      now,
      job.account_id,
      job.tweet_id,
      job.destination_id,
      job.lease_token,
    )
    .run();

  return result.meta.changes === 1;
}

export async function deferCaptureDelivery(
  db: D1Database,
  job: CaptureRelayJob,
  now = Date.now(),
): Promise<boolean> {
  const delay = Math.min(900_000, 15_000 * 2 ** Math.min(job.attempts, 6));

  const result = await db
    .prepare(`
      UPDATE capture_delivery_outbox
      SET next_attempt_at = ?1,
          updated_at = ?2,
          lease_token = NULL,
          lease_until = NULL,
          last_error = 'RELAY_UNAVAILABLE'
      WHERE account_id = ?3
        AND tweet_id = ?4
        AND destination_id = ?5
        AND lease_token = ?6
        AND lease_until > ?2
        AND state = 'sending'
    `)
    .bind(
      now + delay,
      now,
      job.account_id,
      job.tweet_id,
      job.destination_id,
      job.lease_token,
    )
    .run();

  return result.meta.changes === 1;
}
