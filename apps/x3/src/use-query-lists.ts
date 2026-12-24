import { queryListKey } from "./query-list-key";
import { useEffect, useState } from "react";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { accountId, read, type List } from "./list-cache";

export function normalizeQueryLists(lists: readonly List[]): List[] {
  const result = new Map<string, List>();

  for (const list of lists) {
    if (
      !list ||
      typeof list.id !== "string" ||
      !/^\d+$/.test(list.id) ||
      typeof list.name !== "string" ||
      !list.name.trim()
    ) {
      continue;
    }

    result.set(list.id, list);
  }

  return [...result.values()].sort((a, b) =>
    a.name.localeCompare(b.name, "pt-BR", {
      sensitivity: "base",
    }),
  );
}

export function queryListOptions(account: string) {
  return queryOptions({
    queryKey: queryListKey(account),
    networkMode: "always",
    enabled: Boolean(account),
    retry: false,
    refetchOnWindowFocus: true,
    placeholderData: undefined,
    staleTime: 15_000,
    refetchInterval: 30_000,
    queryFn: async ({ signal }) => {
      if (signal.aborted || account !== accountId()) {
        return [];
      }
      const lists = await read<List[]>("lists", [], account);

      if (signal.aborted || account !== accountId()) return [];

      return normalizeQueryLists(Array.isArray(lists) ? lists : []);
    },
  });
}

export function useQueryLists() {
  const [account, setAccount] = useState(accountId);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setAccount(accountId());
    }, 1000);

    return () => window.clearInterval(timer);
  }, []);

  const query = useQuery(queryListOptions(account));

  return {
    lists: account && account === accountId() ? (query.data ?? []) : [],
    loading: query.isLoading,
    error: query.error,
  };
}
