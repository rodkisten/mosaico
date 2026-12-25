type SearchableList = {
  id: string;
  name: string;
};

export function searchableQueryLists<T extends SearchableList>(
  lists: readonly T[],
): T[] {
  const unique = new Map<string, T>();

  for (const list of lists) {
    if (!/^\d{1,30}$/.test(list.id)) continue;

    if (!unique.has(list.id)) {
      unique.set(list.id, list);
    }
  }

  return [...unique.values()];
}

export function filterQueryLists<T extends SearchableList>(
  lists: readonly T[],
  filter: string,
  selectedId: string,
): T[] {
  const term = filter.trim().toLowerCase();

  return searchableQueryLists(lists).filter(
    (list) =>
      list.id === selectedId ||
      list.name.toLowerCase().includes(term) ||
      list.id.includes(term),
  );
}
