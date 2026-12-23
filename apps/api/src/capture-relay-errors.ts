export type RelayFailureCode =
  | "RELAY_AUTH_FAILED"
  | "RELAY_RATE_LIMITED"
  | "RELAY_UNAVAILABLE"
  | "RELAY_INPUT_INVALID"
  | "RELAY_JOB_MISSING"
  | "RELAY_CONTRACT_INVALID";

export type RelayFailureDisposition = "retry" | "failed" | "uncertain";

export class CaptureRelayError extends Error {
  constructor(
    readonly code: RelayFailureCode,
    readonly retryAfterMs?: number,
  ) {
    super(code);
    this.name = "CaptureRelayError";
  }
}

export interface RelayFailurePolicy {
  code: RelayFailureCode;
  disposition: RelayFailureDisposition;
  stopTick: boolean;
  minimumDelayMs: number;
}

export function parseRelayRetryAfter(
  value: string | null,
  now = Date.now(),
): number {
  const fallback = 60_000;
  const maximum = 86_400_000;

  if (!value || value.length > 128) {
    return fallback;
  }

  const delay = /^\d+$/.test(value)
    ? Number(value) * 1000
    : Date.parse(value) - now;

  if (!Number.isFinite(delay)) {
    return fallback;
  }

  return Math.min(maximum, Math.max(fallback, delay));
}

export function relayHttpError(
  status: number,
  retryAfter: string | null = null,
): CaptureRelayError {
  if (status === 401 || status === 403) {
    return new CaptureRelayError("RELAY_AUTH_FAILED");
  }

  if (status === 429) {
    return new CaptureRelayError(
      "RELAY_RATE_LIMITED",
      parseRelayRetryAfter(retryAfter),
    );
  }

  if (status >= 500 || status === 408) {
    return new CaptureRelayError("RELAY_UNAVAILABLE");
  }

  // HTTP rejection alone does not prove that
  // a previous submission had no side effects.
  return new CaptureRelayError("RELAY_CONTRACT_INVALID");
}

export function classifyRelayFailure(error: unknown): RelayFailurePolicy {
  const failure =
    error instanceof CaptureRelayError
      ? error
      : new CaptureRelayError("RELAY_UNAVAILABLE");

  switch (failure.code) {
    case "RELAY_AUTH_FAILED":
      return {
        code: failure.code,
        disposition: "retry",
        stopTick: true,
        minimumDelayMs: 900_000,
      };

    case "RELAY_RATE_LIMITED": {
      const delay = failure.retryAfterMs;

      return {
        code: failure.code,
        disposition: "retry",
        stopTick: true,
        minimumDelayMs:
          typeof delay === "number" && Number.isFinite(delay)
            ? Math.min(86_400_000, Math.max(60_000, delay))
            : 60_000,
      };
    }

    case "RELAY_INPUT_INVALID":
      return {
        code: failure.code,
        disposition: "failed",
        stopTick: false,
        minimumDelayMs: 0,
      };

    case "RELAY_JOB_MISSING":
    case "RELAY_CONTRACT_INVALID":
      return {
        code: failure.code,
        disposition: "uncertain",
        stopTick: true,
        minimumDelayMs: 0,
      };

    default:
      return {
        code: "RELAY_UNAVAILABLE",
        disposition: "retry",
        stopTick: false,
        minimumDelayMs: 30_000,
      };
  }
}
