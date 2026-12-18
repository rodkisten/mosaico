export class RelayHttpError extends Error {
  readonly status: number;
  readonly retryAfter?: number;

  constructor(message: string, status: number, retryAfter?: number) {
    super(message);

    this.name = "RelayHttpError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

export function parseRetryAfter(
  headers = "",
  now = Date.now(),
): number | undefined {
  const value = headers.match(/^retry-after:\s*(.+)$/im)?.[1]?.trim();

  if (!value) return undefined;

  if (/^\d+$/.test(value)) {
    const seconds = Number(value);

    if (Number.isFinite(seconds)) {
      return now + seconds * 1000;
    }
  }

  const date = Date.parse(value);

  return Number.isFinite(date) ? Math.max(now, date) : undefined;
}

export function relayRetryAt(
  error: unknown,
  attempts: number,
  now = Date.now(),
  random = Math.random(),
): number {
  const backoff =
    Math.min(900000, 5000 * 2 ** Math.min(Math.max(0, attempts), 8)) +
    random * 3000;

  let delay = backoff;

  if (error instanceof RelayHttpError) {
    if (error.status === 401 || error.status === 403) {
      delay = Math.max(delay, 900000);
    }

    if (error.status === 429) {
      delay = Math.max(delay, 60000);
    }

    if (error.status >= 400 && error.status < 500 && error.status !== 429) {
      delay = Math.max(delay, 300000);
    }

    return Math.max(now + delay, error.retryAfter ?? 0);
  }

  return now + delay;
}
