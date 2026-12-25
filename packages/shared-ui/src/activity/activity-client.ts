import {
  activityAuthorBatches,
  parseActivityBatch,
  validActivityId,
} from "./activity-response.ts";
import {
  createActivityCache,
  type ActivitySnapshot,
} from "./activity-cache.ts";

type Transport = (
  account: string,
  authors: readonly string[],
) => Promise<unknown>;

export function createActivityClient(transport: Transport) {
  const cache = createActivityCache();
  const pending = new Map<string, Promise<void>>();
  let generation = 0;

  function key(account: string, author: string) {
    return JSON.stringify([account, author]);
  }

  function request(account: string, authors: string[]) {
    const revision = generation;

    const task = Promise.resolve()
      .then(() => transport(account, authors))
      .then((raw) => {
        const response = parseActivityBatch(raw, account, authors);

        if (generation !== revision) return;

        for (const author of authors) {
          cache.write(account, author, {
            counts: response.users[author],
            observedAt: response.observedAt,
          });
        }
      })
      .finally(() => {
        for (const author of authors) {
          const id = key(account, author);
          if (pending.get(id) === task) pending.delete(id);
        }
      });

    for (const author of authors) {
      pending.set(key(account, author), task);
    }

    return task;
  }

  async function read(
    account: string,
    authors: readonly string[],
  ): Promise<Record<string, ActivitySnapshot>> {
    if (!validActivityId(account)) {
      throw Error("Invalid activity account");
    }

    const batches = activityAuthorBatches(authors);
    const result: Record<string, ActivitySnapshot> = {};
    const revision = generation;

    for (const batch of batches) {
      const tasks = new Set<Promise<void>>();
      const missing: string[] = [];

      for (const author of batch) {
        if (cache.read(account, author)) continue;

        const existing = pending.get(key(account, author));

        if (existing) tasks.add(existing);
        else missing.push(author);
      }

      if (missing.length) tasks.add(request(account, missing));

      await Promise.all(tasks);

      if (generation !== revision) {
        throw Error("Activity request invalidated");
      }

      for (const author of batch) {
        const snapshot = cache.read(account, author);

        if (!snapshot) throw Error("Activity snapshot unavailable");

        result[author] = snapshot;
      }
    }

    return result;
  }

  function invalidate(account: string, author?: string) {
    generation++;
    pending.clear();
    cache.invalidate(account, author);
  }

  return { read, invalidate };
}
