export function normalizeAppearanceNumber(
  raw: string | null,
  fallback: number,
  min: number,
  max: number,
): number {
  if (raw === null || raw.trim() === "") return fallback;

  const value = Number(raw);

  return Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;
}

export function normalizeAppearanceFlag(
  raw: string | null,
  fallback = true,
): boolean {
  if (raw === "1") return true;
  if (raw === "0") return false;
  return fallback;
}
