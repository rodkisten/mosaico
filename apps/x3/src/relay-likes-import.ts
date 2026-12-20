import type { RelayLike } from "./relay-likes";
import type { LikesHistory } from "./relay-likes-history";

export const LIKES_PAGE_SIZE = 20;
const MAX_PAGES_PER_RUN = 100;

type Page = { rows: RelayLike[]; cursor?: string };
type Options = {
  history: LikesHistory;
  limit: number;
  signal: AbortSignal;
  fetchPage: (count: number, cursor: string | undefined) => Promise<Page>;
  enqueue: (rows: RelayLike[]) => Promise<number>;
  checkpoint: (history: LikesHistory, imported: number) => void;
};

export async function importLikes(options: Options) {
  if (!Number.isSafeInteger(options.limit) || options.limit < 1)
    throw Error("Quantidade de curtidas inválida");
  const seen = new Set(options.history.ids);
  let queued = options.history.queued;
  let cursor = options.history.cursor;
  let imported = 0;
  const cursors = new Set<string>();
  for (let index = 0; index < MAX_PAGES_PER_RUN; index++) {
    options.signal.throwIfAborted();
    const page = await options.fetchPage(LIKES_PAGE_SIZE, cursor);
    options.signal.throwIfAborted();

    const pending = [
      ...new Map(page.rows.map((row) => [row.id, row])).values(),
    ].filter((row) => !seen.has(row.id));
    const batch = pending.slice(0, options.limit - imported);
    if (batch.length) {
      const added = await options.enqueue(batch);
      if (!Number.isSafeInteger(added) || added < 0 || added > batch.length)
        throw Error("Confirmação da fila inválida");
      queued += added;
      for (const row of batch) seen.add(row.id);
      imported += batch.length;
    }

    // Re-read a partial page (with the same count) rather than losing its tail.
    const partial = batch.length < pending.length;
    const repeated = Boolean(
      page.cursor && (page.cursor === cursor || cursors.has(page.cursor)),
    );
    const next = partial || repeated ? cursor : page.cursor;
    options.checkpoint(
      {
        ...options.history,
        ids: [...seen],
        queued,
        cursor: next,
        updatedAt: Date.now(),
      },
      imported,
    );
    // Queue acceptance must be checkpointed even when pause arrives during enqueue.
    options.signal.throwIfAborted();
    if (repeated) throw Error("Cursor repetido. Importação pausada.");
    if (partial || imported >= options.limit)
      return { imported, reason: "limit" as const };
    if (!page.cursor) return { imported, reason: "end" as const };
    cursors.add(page.cursor);
    cursor = page.cursor;
  }
  return { imported, reason: "page-budget" as const };
}
