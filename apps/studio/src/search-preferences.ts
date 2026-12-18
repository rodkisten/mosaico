export function readSearchPreferences(key: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
  } catch {
    // Storage is optional.
  }
  return {};
}

export function restorePreference<T extends string | number | boolean>(
  value: unknown,
  fallback: T,
): T {
  return typeof value === typeof fallback ? (value as T) : fallback;
}
