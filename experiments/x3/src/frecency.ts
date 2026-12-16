export type Usage = { count: number; lastUsed: number; weight: number };
const DAY = 86_400_000;
const decay = (elapsed: number, halfLife: number) =>
  Math.pow(2, -Math.max(0, elapsed) / (halfLife * DAY));

export function recordUsage(previous: Usage | undefined, now = Date.now()): Usage {
  const at = Math.max(now, previous?.lastUsed ?? 0);
  return {
    count: (previous?.count ?? 0) + 1,
    lastUsed: at,
    weight: (previous ? previous.weight * decay(at - previous.lastUsed, 7) : 0) + 1,
  };
}

export function frecency(usage: Usage | undefined, now = Date.now()): number {
  if (!usage) return 0;
  const age = now - usage.lastUsed;
  return usage.weight * decay(age, 7) + 7 * decay(age, 0.5);
}

