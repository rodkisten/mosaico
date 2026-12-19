import { useEffect, useState } from "react";

const key = "mosaico.search.favorite-terms.v1";
const queueKey = key + ".pending";
const event = "mosaico:favorite-terms";
type Mutation = { term: string; add: boolean; id: string };
let syncing = false;

function read<T>(name: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(name) ?? "null") ?? fallback;
  } catch {
    return fallback;
  }
}

export function readFavoriteTerms(): string[] {
  const items = read<unknown>(key, []);
  return Array.isArray(items)
    ? items
        .filter(
          (item): item is string =>
            typeof item === "string" && item.length <= 300,
        )
        .slice(0, 500)
    : [];
}

function save(items: string[]) {
  localStorage.setItem(key, JSON.stringify(items));
  window.dispatchEvent(new Event(event));
}

export async function syncFavoriteTerms() {
  if (syncing) return;
  const token = localStorage.getItem("mosaico.search.memory.token");
  if (!token) return;
  syncing = true;
  try {
    const headers = {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    };
    const request = (method: string, term?: string) =>
      fetch("/api/memory/terms", {
        method,
        headers,
        cache: "no-store",
        ...(term === undefined ? {} : { body: JSON.stringify({ term }) }),
      });
    if (!localStorage.getItem(key + ".migrated")) {
      const pending = read<Mutation[]>(queueKey, []);
      const existing = new Set(pending.map((item) => item.term));
      localStorage.setItem(
        queueKey,
        JSON.stringify([
          ...readFavoriteTerms()
            .filter((term) => !existing.has(term))
            .map((term) => ({ term, add: true, id: crypto.randomUUID() })),
          ...pending,
        ]),
      );
      localStorage.setItem(key + ".migrated", "1");
    }
    for (const item of read<Mutation[]>(queueKey, [])) {
      const response = await request(item.add ? "POST" : "DELETE", item.term);
      if (!response.ok) throw new Error("Favorite sync failed");
      localStorage.setItem(
        queueKey,
        JSON.stringify(
          read<Mutation[]>(queueKey, []).filter(
            (entry) => entry.id !== item.id,
          ),
        ),
      );
    }
    const response = await request("GET");
    if (!response.ok) throw new Error("Favorite sync failed");
    const rows = (await response.json()) as { term: string }[];
    const merged = new Set(rows.map((row) => row.term));
    for (const item of read<Mutation[]>(queueKey, [])) {
      if (item.add) merged.add(item.term);
      else merged.delete(item.term);
    }
    save([...merged]);
  } catch {
    // Keep local changes queued until the next successful connection.
  } finally {
    syncing = false;
  }
}

export function toggleFavoriteTerm(term: string) {
  if (!term.trim() || term.length > 300) return;
  const items = readFavoriteTerms();
  const add = !items.includes(term);
  const pending = read<Mutation[]>(queueKey, []);
  localStorage.setItem(
    queueKey,
    JSON.stringify([...pending, { term, add, id: crypto.randomUUID() }]),
  );
  save(add ? [term, ...items] : items.filter((item) => item !== term));
  void syncFavoriteTerms();
}

export function useFavoriteTerms() {
  const [items, setItems] = useState<string[]>([]);
  useEffect(() => {
    const refresh = () => setItems(readFavoriteTerms());
    const reconnect = () => {
      void syncFavoriteTerms();
    };
    refresh();
    reconnect();
    window.addEventListener(event, refresh);
    window.addEventListener("storage", refresh);
    window.addEventListener("online", reconnect);
    window.addEventListener("focus", reconnect);
    return () => {
      window.removeEventListener(event, refresh);
      window.removeEventListener("storage", refresh);
      window.removeEventListener("online", reconnect);
      window.removeEventListener("focus", reconnect);
    };
  }, []);
  return items;
}
