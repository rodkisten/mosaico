export type Budget = {
  remaining: number | null;
  resetAt: number | null;
  cooldownUntil: number | null;
  probeUntil: number | null;
};

export type Reservation = {
  allowed: boolean;
  reason: "budget" | "probe" | "cooldown" | "exhausted" | "invalid";
  retryAt: number | null;
  budget: Budget;
};

export function reserveBudget(
  budget: Budget,
  now: number,
  cost = 1,
): Reservation {
  const deny = (
    reason: Reservation["reason"],
    retryAt: number | null,
  ): Reservation => ({ allowed: false, reason, retryAt, budget });

  if (!Number.isSafeInteger(cost) || cost !== 1) {
    return deny("invalid", null);
  }
  if (budget.cooldownUntil !== null && budget.cooldownUntil > now) {
    return deny("cooldown", budget.cooldownUntil);
  }
  if (
    budget.remaining === null ||
    budget.resetAt === null ||
    budget.resetAt <= now
  ) {
    if (budget.probeUntil !== null && budget.probeUntil > now) {
      return deny("cooldown", budget.probeUntil);
    }
    return {
      allowed: true,
      reason: "probe",
      retryAt: null,
      budget: { ...budget, remaining: null, probeUntil: now + 60_000 },
    };
  }
  if (budget.remaining < cost) {
    return deny("exhausted", budget.resetAt);
  }
  return {
    allowed: true,
    reason: "budget",
    retryAt: null,
    budget: { ...budget, remaining: budget.remaining - cost },
  };
}
