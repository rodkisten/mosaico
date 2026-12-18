import { useEffect, useState } from "react";

const key = "mosaico.search.favorite-terms.v1";
const event = "mosaico:favorite-terms";

export function readFavoriteTerms(): string[] {
  try {
    const items: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(items)
      ? items.filter((item): item is string => typeof item === "string" && item.length <= 300).slice(0, 200)
      : [];
  } catch {
    return [];
  }
}

export function toggleFavoriteTerm(term: string) {
  const items = readFavoriteTerms();
  const next = items.includes(term) ? items.filter((item) => item !== term) : [term, ...items].slice(0, 200);
  localStorage.setItem(key, JSON.stringify(next));
  window.dispatchEvent(new Event(event));
}

export function useFavoriteTerms() {
  const [items, setItems] = useState<string[]>([]);
  useEffect(() => {
    const refresh = () => setItems(readFavoriteTerms());
    refresh();
    window.addEventListener(event, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(event, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);
  return items;
}
