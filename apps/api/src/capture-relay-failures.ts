import type { CaptureRelayJob } from "./capture-relay-repository";

import type { RelayFailurePolicy } from "./capture-relay-errors";

export function resolveFailureTransition(
  job: CaptureRelayJob,
  policy: RelayFailurePolicy,
  now = Date.now(),
) {
  const backoff = Math.min(900_000, 15_000 * 2 ** Math.min(job.attempts, 6));

  const state =
    policy.disposition === "retry"
      ? "sending"
      : policy.disposition === "failed" && !job.relay_job_id
        ? "failed"
        : "uncertain";

  const nextAttemptAt =
    state === "sending" ? now + Math.max(backoff, policy.minimumDelayMs) : now;

  return {
    state,
    nextAttemptAt,
    error: policy.code,
  } as const;
}

export async function persistCaptureRelayFailure(
  db: D1Database,
  job: CaptureRelayJob,
  policy: RelayFailurePolicy,
  now = Date.now(),
): Promise<boolean> {
  const transition = resolveFailureTransition(job, policy, now);

  const result = await db
    .prepare(`
      UPDATE capture_delivery_outbox
      SET state = ?1,
          next_attempt_at = ?2,
          updated_at = ?3,
          last_error = ?4,
          lease_token = NULL,
          lease_until = NULL
      WHERE account_id = ?5
        AND tweet_id = ?6
        AND destination_id = ?7
        AND lease_token = ?8
        AND lease_until > ?3
        AND state = 'sending'
        AND relay_job_id IS ?9
    `)
    .bind(
      transition.state,
      transition.nextAttemptAt,
      now,
      transition.error,
      job.account_id,
      job.tweet_id,
      job.destination_id,
      job.lease_token,
      job.relay_job_id,
    )
    .run();

  return result.meta.changes === 1;
}
