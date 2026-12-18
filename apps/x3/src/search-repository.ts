import { databaseName } from "./channel";
import { accountId } from "./list-cache";

export type SearchEntry = { query: string; usedAt: number; uses: number };
export type SearchPreset = {
  id: string;
  name: string;
  fields: Record<string, string>;
};
export type SearchState = {
  draft: Record<string, string>;
  history: SearchEntry[];
  favorites: string[];
  presets: SearchPreset[];
};

export const emptySearchState = (): SearchState => ({
  draft: {},
  history: [],
  favorites: [],
  presets: [],
});

function openSearchDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName("x3-search"), 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("accounts");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Search database blocked"));
  });
}

export async function readSearch(account = accountId()): Promise<SearchState> {
  if (!account) return emptySearchState();
  const db = await openSearchDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = db
        .transaction("accounts")
        .objectStore("accounts")
        .get(account);
      request.onsuccess = () => resolve(request.result ?? emptySearchState());
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function updateSearch(
  account: string,
  update: (state: SearchState) => SearchState,
): Promise<void> {
  if (!account || account !== accountId())
    throw new Error("Account unavailable or changed");
  const db = await openSearchDatabase();
  try {
    if (account !== accountId()) throw new Error("Account changed");
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("accounts", "readwrite");
      const store = tx.objectStore("accounts");
      const request = store.get(account);
      let failure: unknown;
      request.onsuccess = () => {
        try {
          if (account !== accountId()) throw new Error("Account changed");
          store.put(update(request.result ?? emptySearchState()), account);
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () =>
        reject(failure ?? tx.error ?? new Error("Search transaction aborted"));
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export function recordSearch(
  state: SearchState,
  query: string,
  now = Date.now(),
): SearchState {
  const value = query.trim();
  if (!value) return state;
  const previous = state.history.find((entry) => entry.query === value);
  return {
    ...state,
    history: [
      { query: value, usedAt: now, uses: (previous?.uses ?? 0) + 1 },
      ...state.history.filter((entry) => entry.query !== value),
    ].slice(0, 200),
  };
}
