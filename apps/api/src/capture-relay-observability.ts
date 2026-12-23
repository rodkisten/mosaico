const states = ["pending", "sending", "sent", "failed", "uncertain"] as const;

type DeliveryState = (typeof states)[number];

interface QueueRow {
  state: DeliveryState;
  total: number;
  due: number;
  leased: number;
  expired: number;
  oldest_due_at: number | null;
  transport_failures: number;
}

export async function readCaptureRelayMetrics(
  db: D1Database,
  accountId: string,
  now = Date.now(),
) {
  if (!/^\d{1,30}$/.test(accountId)) {
    throw new Error("INVALID_ACCOUNT_ID");
  }

  const response = await db
    .prepare(`
      SELECT
        state,
        COUNT(*) AS total,
        SUM(CASE
          WHEN state IN ('pending', 'sending')
            AND next_attempt_at <= ?1
            AND (lease_until IS NULL OR lease_until <= ?1)
          THEN 1 ELSE 0
        END) AS due,
        SUM(CASE
          WHEN state = 'sending' AND lease_until > ?1
          THEN 1 ELSE 0
        END) AS leased,
        SUM(CASE
          WHEN state = 'sending' AND lease_until <= ?1
          THEN 1 ELSE 0
        END) AS expired,
        MIN(CASE
          WHEN state IN ('pending', 'sending')
            AND next_attempt_at <= ?1
            AND (lease_until IS NULL OR lease_until <= ?1)
          THEN next_attempt_at ELSE NULL
        END) AS oldest_due_at,
        SUM(transport_failures) AS transport_failures
      FROM capture_delivery_outbox
      WHERE account_id = ?2
      GROUP BY state
    `)
    .bind(now, accountId)
    .all<QueueRow>();

  const rows = response.results;

  const counts = Object.fromEntries(
    states.map((state) => [
      state,
      rows.find((row) => row.state === state)?.total ?? 0,
    ]),
  ) as Record<DeliveryState, number>;

  const oldestDueAt = rows.reduce<number | null>((oldest, row) => {
    if (row.oldest_due_at === null) return oldest;
    return oldest === null
      ? row.oldest_due_at
      : Math.min(oldest, row.oldest_due_at);
  }, null);

  return {
    observedAt: now,
    counts,
    total: rows.reduce((sum, row) => sum + row.total, 0),
    due: rows.reduce((sum, row) => sum + row.due, 0),
    leased: rows.reduce((sum, row) => sum + row.leased, 0),
    expired: rows.reduce((sum, row) => sum + row.expired, 0),
    transportFailures: rows.reduce(
      (sum, row) => sum + row.transport_failures,
      0,
    ),
    oldestDueAt,
    overdueMs: oldestDueAt === null ? 0 : Math.max(0, now - oldestDueAt),
  };
}

interface CircuitRow {
  state: "closed" | "open" | "half-open";
  consecutive_failures: number;
  open_until: number;
  last_error: string | null;
  lease_until: number | null;
  updated_at: number;
}

export async function readCaptureRelayCircuit(
  db: D1Database,
  now = Date.now(),
) {
  const row = await db
    .prepare(`
      SELECT
        state,
        consecutive_failures,
        open_until,
        last_error,
        lease_until,
        updated_at
      FROM capture_relay_circuit
      WHERE id = 1
    `)
    .first<CircuitRow>();

  if (!row) {
    return {
      available: false,
      observedAt: now,
    } as const;
  }

  const errorCodes = new Set([
    "RELAY_AUTH_FAILED",
    "RELAY_RATE_LIMITED",
    "RELAY_UNAVAILABLE",
    "RELAY_INPUT_INVALID",
    "RELAY_JOB_MISSING",
    "RELAY_CONTRACT_INVALID",
    "RELAY_RETRY_EXHAUSTED",
  ]);

  return {
    available: true,
    observedAt: now,
    state: row.state,
    consecutiveFailures: row.consecutive_failures,
    openUntil: row.open_until,
    cooldownMs: Math.max(0, row.open_until - now),
    probeEligible:
      row.state !== "closed" &&
      row.open_until <= now &&
      (row.lease_until === null || row.lease_until <= now),
    leaseActive: row.lease_until !== null && row.lease_until > now,
    lastError:
      row.last_error === null
        ? null
        : errorCodes.has(row.last_error)
          ? row.last_error
          : "UNKNOWN",
    updatedAt: row.updated_at,
  } as const;
}
