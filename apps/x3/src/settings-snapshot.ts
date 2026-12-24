export function normalizeSettings<K extends string>(
  defaults: Record<K, boolean>,
  input: unknown,
): Record<K, boolean> {
  const result = { ...defaults };

  if (!input || typeof input !== "object") {
    return result;
  }

  const values = input as Record<string, unknown>;

  for (const key of Object.keys(defaults) as K[]) {
    if (typeof values[key] === "boolean") {
      result[key] = values[key];
    }
  }

  return result;
}

export function normalizeSettingsPatch<K extends string>(
  defaults: Record<K, boolean>,
  input: unknown,
): Partial<Record<K, boolean>> {
  const result: Partial<Record<K, boolean>> = {};

  if (!input || typeof input !== "object") {
    return result;
  }

  const values = input as Record<string, unknown>;

  for (const key of Object.keys(defaults) as K[]) {
    if (typeof values[key] === "boolean") {
      result[key] = values[key];
    }
  }

  return result;
}

export function mergeSettings<K extends string>(
  defaults: Record<K, boolean>,
  ...snapshots: unknown[]
): Record<K, boolean> {
  const result = { ...defaults };

  for (const snapshot of snapshots) {
    Object.assign(result, normalizeSettingsPatch(defaults, snapshot));
  }

  return result;
}
