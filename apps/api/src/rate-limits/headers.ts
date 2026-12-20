export type RateLimitObservation = {
  limit: number | null;
  remaining: number | null;
  resetAt: number | null;
  retryAt: number | null;
  status: number;
  observedAt: number;
};

function readInteger(value: string | null): number | null {
  if (value === null || !/^\d+$/.test(value.trim())) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function readRetryAt(value: string | null, now: number): number | null {
  if (value === null) return null;
  const seconds = readInteger(value);
  const timestamp =
    seconds === null ? Date.parse(value) : now + seconds * 1000;
  return Number.isSafeInteger(timestamp) ? Math.max(now, timestamp) : null;
}

export function observeRateLimit(
  headers: Pick<Headers, "get">,
  status: number,
  now = Date.now(),
): RateLimitObservation {
  const reset = readInteger(headers.get("x-rate-limit-reset"));
  const resetAt =
    reset !== null && Number.isSafeInteger(reset * 1000)
      ? reset * 1000
      : null;

  return {
    limit: readInteger(headers.get("x-rate-limit-limit")),
    remaining: readInteger(headers.get("x-rate-limit-remaining")),
    resetAt,
    retryAt: readRetryAt(headers.get("retry-after"), now),
    status,
    observedAt: now,
  };
}

export function getCooldownUntil(
  observation: RateLimitObservation,
  fallbackMs = 60_000,
): number | null {
  const { status, remaining, resetAt, retryAt, observedAt } = observation;
  if (status !== 429 && remaining !== 0) return null;

  const deadlines = [resetAt, retryAt].filter(
    (value): value is number => value !== null && value > observedAt,
  );

  return deadlines.length > 0
    ? Math.max(...deadlines)
    : observedAt + fallbackMs;
}
