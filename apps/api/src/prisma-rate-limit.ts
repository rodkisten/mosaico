import type { PrismaListAction } from "./prisma-list-provider.ts";

export class PrismaRateLimitError extends Error {
  constructor(
    readonly action: PrismaListAction,
    readonly until: number,
  ) {
    super("RATE_LIMITED");
  }
}

export function rateLimitUntil(
  headers: Headers,
  status: number,
  now = Date.now(),
) {
  const reset = headers.get("x-rate-limit-reset");
  const remaining = headers.get("x-rate-limit-remaining");
  const retry = headers.get("Retry-After");
  const timestamp = reset && /^\d+$/.test(reset) ? Number(reset) * 1000 : 0;
  const resetAt =
    Number.isSafeInteger(timestamp) && timestamp > now ? timestamp + 1000 : 0;
  if (status !== 429) return remaining === "0" ? resetAt : 0;

  const retryAt = retry
    ? /^\d+$/.test(retry)
      ? now + Number(retry) * 1000
      : Date.parse(retry)
    : 0;
  const safeRetry = Number.isSafeInteger(retryAt) ? retryAt : 0;
  // No usable server deadline means a conservative bounded cooldown.
  return Math.max(now + 300000, resetAt, safeRetry);
}
