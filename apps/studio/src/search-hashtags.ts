import { useEffect, useState } from "react";
import type { List } from "./search-list-catalog";

const key = "mosaico.search.hashtags.v1";
const event = "mosaico:hashtags";
type Entry = { term: string; count: number; last: number };

export function hashtags(query: string): string[] {
  return [
    ...new Set(
      (query.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((tag) => tag.toLowerCase()),
    ),
  ];
}

function read(): Entry[] {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export function recordHashtags(query: string) {
  try {
    const entries = new Map(read().map((entry) => [entry.term, entry]));
    for (const term of hashtags(query)) {
      entries.set(term, {
        term,
        count: (entries.get(term)?.count ?? 0) + 1,
        last: Date.now(),
      });
    }
    localStorage.setItem(
      key,
      JSON.stringify(
        [...entries.values()].sort((a, b) => b.last - a.last).slice(0, 1000),
      ),
    );
    window.dispatchEvent(new Event(event));
  } catch {
    // History is optional.
  }
}

export function hashtagList(term: string, lists: List[]) {
  const name = term.replace(/^-?#/, "").toLowerCase();
  return lists.find(
    (list) => list.name.trim().replace(/^#/, "").toLowerCase() === name,
  );
}

export function useHashtags() {
  const [local, setLocal] = useState<Entry[]>([]);
  const [remote, setRemote] = useState<Entry[]>([]);
  useEffect(() => {
    const refresh = () => setLocal(read());
    const load = async () => {
      try {
        const token = localStorage.getItem("mosaico.search.memory.token");
        if (!token) return;
        const response = await fetch("/api/memory/history", {
          headers: { Authorization: "Bearer " + token },
          cache: "no-store",
        });
        if (!response.ok) return;
        const rows = (await response.json()) as {
          query: string;
          use_count: number;
          last_used_at: number;
        }[];
        const entries = new Map<string, Entry>();
        for (const row of rows) {
          for (const term of hashtags(row.query)) {
            const old = entries.get(term);
            entries.set(term, {
              term,
              count: (old?.count ?? 0) + row.use_count,
              last: Math.max(old?.last ?? 0, row.last_used_at * 1000),
            });
          }
        }
        setRemote([...entries.values()]);
      } catch {
        // Use local history while offline.
      }
    };
    refresh();
    void load();
    window.addEventListener(event, refresh);
    window.addEventListener("focus", load);
    return () => {
      window.removeEventListener(event, refresh);
      window.removeEventListener("focus", load);
    };
  }, []);
  const merged = new Map(local.map((entry) => [entry.term, entry]));
  for (const entry of remote) {
    const old = merged.get(entry.term);
    merged.set(entry.term, {
      ...entry,
      count: Math.max(entry.count, old?.count ?? 0),
      last: Math.max(entry.last, old?.last ?? 0),
    });
  }
  return [...merged.values()].sort(
    (a, b) => b.count - a.count || b.last - a.last,
  );
}
