import type { SearchEntry, SearchState } from "./search-repository";
export function rankHistory(entries: SearchEntry[], now = Date.now()) {
  const score = (entry: SearchEntry) =>
    Math.log2(1 + entry.uses) /
    (1 + Math.max(0, now - entry.usedAt) / 604800000);
  return [...entries].sort(
    (a, b) => score(b) - score(a) || b.usedAt - a.usedAt,
  );
}
export function toggleFavorite(state: SearchState, query: string): SearchState {
  const value = query.trim();
  if (!value) return state;
  return {
    ...state,
    favorites: state.favorites.includes(value)
      ? state.favorites.filter((x) => x !== value)
      : [value, ...state.favorites],
  };
}
