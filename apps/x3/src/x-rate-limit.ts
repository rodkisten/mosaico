const cooldowns = new Map<string, number>();

export function xRateLimitUntil(
  status: number,
  remaining: string | null,
  reset: string | null,
  retryAfter: string | null,
  now = Date.now(),
): number {
  const resetAt = reset && /^\d+$/.test(reset) ? Number(reset) * 1000 : 0;
  const resetUntil =
    Number.isSafeInteger(resetAt) && resetAt > now ? resetAt + 1000 : 0;
  if (status === 429) {
    const retry =
      retryAfter && /^\d+$/.test(retryAfter)
        ? Number(retryAfter) * 1000
        : retryAfter
          ? Date.parse(retryAfter) - now
          : 0;
    return Math.max(
      resetUntil,
      now + Math.max(300000, Number.isFinite(retry) ? retry : 0),
    );
  }
  return remaining === "0" ? resetUntil : 0;
}

const key = (account: string) => "x3:x-rate-limit:" + account;

export function readXCooldown(account: string): number {
  if (!/^\d+$/.test(account)) return 0;
  let persisted = 0;
  try {
    persisted = Number(localStorage.getItem(key(account))) || 0;
  } catch {}
  return Math.max(
    cooldowns.get(account) ?? 0,
    Number.isSafeInteger(persisted) ? persisted : 0,
  );
}

export function deferXCooldown(account: string, until: number) {
  if (!/^\d+$/.test(account) || !Number.isSafeInteger(until)) return;
  const next = Math.max(readXCooldown(account), until);
  cooldowns.set(account, next);
  try {
    localStorage.setItem(key(account), String(next));
  } catch {}
}
