import type { ActivityCounts } from "./activity-response.ts";

export type ActivitySnapshot = {
  counts: ActivityCounts;
  observedAt: number;
};

type Entry = {
  snapshot: ActivitySnapshot;
  expiresAt: number;
};

export function createActivityCache({
  ttlMs = 30_000,
  capacity = 2_000,
  clock = Date.now,
}: {
  ttlMs?: number;
  capacity?: number;
  clock?: () => number;
} = {}) {
  const entries = new Map<string, Map<string, Entry>>();

  function read(account: string, author: string) {
    const bucket = entries.get(account);
    const entry = bucket?.get(author);

    if (!entry) return undefined;

    if (entry.expiresAt <= clock()) {
      bucket?.delete(author);
      if (bucket?.size === 0) entries.delete(account);
      return undefined;
    }

    return entry.snapshot;
  }

  function prune() {
    let size = 0;

    for (const [account, bucket] of entries) {
      for (const [author, entry] of bucket) {
        if (entry.expiresAt <= clock()) bucket.delete(author);
      }

      if (bucket.size === 0) entries.delete(account);
      size += bucket.size;
    }

    for (const [account, bucket] of entries) {
      if (size <= capacity) break;

      for (const author of bucket.keys()) {
        if (size <= capacity) break;
        bucket.delete(author);
        size--;
      }

      if (bucket.size === 0) entries.delete(account);
    }
  }

  function write(account: string, author: string, snapshot: ActivitySnapshot) {
    const bucket = entries.get(account) ?? new Map<string, Entry>();
    const previous = bucket.get(author);

    if (previous && previous.snapshot.observedAt > snapshot.observedAt) {
      return;
    }

    bucket.delete(author);
    bucket.set(author, {
      snapshot,
      expiresAt: clock() + ttlMs,
    });

    entries.set(account, bucket);
    prune();
  }

  function invalidate(account: string, author?: string) {
    if (author === undefined) {
      entries.delete(account);
      return;
    }

    const bucket = entries.get(account);
    bucket?.delete(author);
    if (bucket?.size === 0) entries.delete(account);
  }

  return { read, write, invalidate };
}
