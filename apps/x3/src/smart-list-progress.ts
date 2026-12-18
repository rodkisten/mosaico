export interface SmartListProgress {
  added: number;
  removed: number;
}

export function createSmartListProgress() {
  let added = 0;
  let removed = 0;

  return {
    confirmAddition() {
      added++;
    },
    confirmRemoval() {
      removed++;
    },
    snapshot(): SmartListProgress {
      return { added, removed };
    },
  };
}

export function smartListError(error: unknown) {
  return String(error).slice(0, 2000);
}

export async function flushSmartListEntries(
  keys: readonly string[],
  read: (key: string) => string | null,
  send: (raw: string) => Promise<void>,
  remove: (key: string) => void,
) {
  const failures: unknown[] = [];

  for (const key of keys) {
    const raw = read(key);
    if (!raw) continue;

    try {
      await send(raw);

      if (read(key) === raw) {
        remove(key);
      }
    } catch (error) {
      failures.push(error);
    }
  }

  return failures;
}
