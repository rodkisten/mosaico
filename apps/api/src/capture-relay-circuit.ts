import type { RelayFailurePolicy } from "./capture-relay-errors";

export const CIRCUIT_LEASE_MS = 120_000;
export const CIRCUIT_FAILURE_THRESHOLD = 3;
export const CIRCUIT_RECOVERY_MS = 300_000;

export interface CircuitLease {
  lease_token: string;
  lease_until: number;
  state: "closed" | "half-open";
  consecutive_failures: number;
}

export function circuitFailureDelay(
  policy: RelayFailurePolicy,
  failures: number,
  halfOpen = false,
): number {
  switch (policy.code) {
    case "RELAY_AUTH_FAILED":
      return Math.max(900_000, policy.minimumDelayMs);

    case "RELAY_RATE_LIMITED":
      return Math.max(60_000, policy.minimumDelayMs);

    case "RELAY_CONTRACT_INVALID":
      return 900_000;

    case "RELAY_UNAVAILABLE":
      return halfOpen || failures >= CIRCUIT_FAILURE_THRESHOLD
        ? CIRCUIT_RECOVERY_MS
        : 0;

    default:
      return 0;
  }
}

export async function acquireRelayCircuit(
  db: D1Database,
  now = Date.now(),
): Promise<CircuitLease | null> {
  const token = crypto.randomUUID();

  return db
    .prepare(`
      UPDATE capture_relay_circuit
      SET lease_token = ?1,
          lease_until = ?2,
          state = CASE
            WHEN state = 'closed' THEN 'closed'
            ELSE 'half-open'
          END,
          updated_at = ?3
      WHERE id = 1
        AND (
          lease_until IS NULL
          OR lease_until <= ?3
        )
        AND (
          state != 'open'
          OR open_until <= ?3
        )
      RETURNING
        lease_token,
        lease_until,
        state,
        consecutive_failures
    `)
    .bind(token, now + CIRCUIT_LEASE_MS, now)
    .first<CircuitLease>();
}

export async function checkRelayCircuit(
  db: D1Database,
  lease: CircuitLease,
  now = Date.now(),
): Promise<boolean> {
  const row = await db
    .prepare(`
      SELECT id
      FROM capture_relay_circuit
      WHERE id = 1
        AND lease_token = ?1
        AND lease_until > ?2
        AND state IN ('closed', 'half-open')
    `)
    .bind(lease.lease_token, now)
    .first();

  return row !== null;
}

export async function recordCircuitFailure(
  db: D1Database,
  lease: CircuitLease,
  policy: RelayFailurePolicy,
  now = Date.now(),
): Promise<boolean> {
  if (
    policy.code === "RELAY_INPUT_INVALID" ||
    policy.code === "RELAY_JOB_MISSING"
  ) {
    return checkRelayCircuit(db, lease, now);
  }

  const failures = lease.consecutive_failures + 1;

  const delay = circuitFailureDelay(
    policy,
    failures,
    lease.state === "half-open",
  );

  const result = await db
    .prepare(`
      UPDATE capture_relay_circuit
      SET consecutive_failures = ?1,
          state = CASE
            WHEN ?2 > 0 THEN 'open'
            ELSE state
          END,
          open_until = CASE
            WHEN ?2 > 0 THEN MAX(open_until, ?3 + ?2)
            ELSE open_until
          END,
          last_error = ?4,
          updated_at = ?3
      WHERE id = 1
        AND lease_token = ?5
        AND lease_until > ?3
        AND state IN ('closed', 'half-open')
    `)
    .bind(failures, delay, now, policy.code, lease.lease_token)
    .run();

  if (result.meta.changes !== 1) {
    return false;
  }

  lease.consecutive_failures = failures;

  return delay === 0;
}

export async function recordCircuitSuccess(
  db: D1Database,
  lease: CircuitLease,
  now = Date.now(),
): Promise<boolean> {
  const result = await db
    .prepare(`
      UPDATE capture_relay_circuit
      SET state = 'closed',
          consecutive_failures = 0,
          open_until = 0,
          last_error = NULL,
          updated_at = ?1
      WHERE id = 1
        AND lease_token = ?2
        AND lease_until > ?1
        AND state IN ('closed', 'half-open')
    `)
    .bind(now, lease.lease_token)
    .run();

  if (result.meta.changes !== 1) {
    return false;
  }

  lease.state = "closed";
  lease.consecutive_failures = 0;

  return true;
}

export async function releaseRelayCircuit(
  db: D1Database,
  lease: CircuitLease,
  now = Date.now(),
): Promise<boolean> {
  const result = await db
    .prepare(`
      UPDATE capture_relay_circuit
      SET lease_token = NULL,
          lease_until = NULL,
          updated_at = ?1
      WHERE id = 1
        AND lease_token = ?2
        AND lease_until > ?1
    `)
    .bind(now, lease.lease_token)
    .run();

  return result.meta.changes === 1;
}
