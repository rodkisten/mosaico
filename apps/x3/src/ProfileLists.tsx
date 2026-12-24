import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { accountId, read, save, type List } from "./list-cache";
import { profileMemberships } from "./list-api";
import { NativePortal, useNativeLocation } from "./native-portal";
import { timelineDeepLink, timelineUrl } from "./timeline";

export function ProfileLists({
  enabled,
  native,
  open,
}: {
  enabled: boolean;
  native: boolean;
  open: (handle: string) => void;
}) {
  const url = useNativeLocation();
  const handle = url
    .split("?")[0]
    .match(
      /^\/([a-z0-9_]{1,15})(?:\/(?:media|with_replies|highlights|articles|reposts|likes))?\/?$/i,
    )?.[1];
  const account = accountId();
  const client = useQueryClient();
  const normalizedHandle = handle?.toLowerCase() ?? "";
  const cacheKey = "profile-memberships:" + normalizedHandle;
  const cacheQueryKey = [
    "profile-memberships-cache",
    account,
    normalizedHandle,
  ];
  const reserved = new Set([
    "home",
    "explore",
    "search",
    "notifications",
    "messages",
    "settings",
    "compose",
    "i",
    "bookmarks",
    "lists",
    "premium",
    "grok",
  ]);
  const active = Boolean(
    enabled && account && handle && !reserved.has(handle.toLowerCase()),
  );
  const cached = useQuery({
    queryKey: cacheQueryKey,
    networkMode: "always",
    enabled: active,
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async ({ signal }) => {
      const rows = await read<List[] | null>(cacheKey, null, account).catch(
        () => null,
      );

      signal.throwIfAborted();

      if (account !== accountId()) throw Error("Conta alterada");

      return Array.isArray(rows) ? rows : null;
    },
  });

  const remote = useQuery({
    queryKey: ["profile-memberships", account, normalizedHandle],
    enabled: active && cached.isFetched,
    staleTime: 60000,
    queryFn: async ({ signal }) => {
      if (!handle || account !== accountId()) throw Error("Sessão alterada");

      const lists = await profileMemberships(handle, signal);

      signal.throwIfAborted();

      if (account !== accountId()) throw Error("Conta alterada");

      await save(cacheKey, lists, account).catch(() => {});

      signal.throwIfAborted();

      if (account !== accountId()) throw Error("Conta alterada");

      client.setQueryData(cacheQueryKey, lists);

      return lists;
    },
  });

  const data = remote.data ?? cached.data ?? [];
  const hasSnapshot = remote.data !== undefined || Array.isArray(cached.data);

  const isFetching = cached.isFetching || remote.isFetching;

  const isError = remote.isError;
  const refetch = remote.refetch;

  const summary = hasSnapshot
    ? String(data.length)
    : isFetching
      ? "Carregando…"
      : "Não consultado";

  const usingFallback = remote.data === undefined && Array.isArray(cached.data);

  useEffect(() => {
    const update = () => {
      void client.invalidateQueries({
        queryKey: ["profile-memberships-cache", account],
      });
      void client.invalidateQueries({
        queryKey: ["profile-memberships", account],
      });
    };
    document.addEventListener("x3:membership-changed", update);
    window.addEventListener("x3:add-to-list", update);
    window.addEventListener("x3:remove-from-list", update);
    return () => {
      document.removeEventListener("x3:membership-changed", update);
      window.removeEventListener("x3:add-to-list", update);
      window.removeEventListener("x3:remove-from-list", update);
    };
  }, [client, account]);
  return (
    <NativePortal
      enabled={active}
      selector={`a[href="/${handle}/followers" i]:not(article *):not([role="article"] *), a[href="/${handle}/followers/" i]:not(article *), a[href="/${handle}/verified_followers" i]:not(article *)`}
      name="profile-lists"
    >
      <div
        aria-label="Nas minhas listas"
        className="flex min-w-0 flex-wrap gap-1 py-0.5"
      >
        <div className="flex w-full flex-wrap items-center gap-x-2 text-xs font-medium">
          Nas minhas listas · {summary}{" "}
          {isFetching && hasSnapshot && (
            <span className="ml-1 font-normal opacity-60" role="status">
              Atualizando…
            </span>
          )}
          {handle && (
            <button
              type="button"
              className="text-[#1d9bf0]"
              onClick={() => open(handle)}
            >
              Gerenciar listas
            </button>
          )}
        </div>
        {isError && (
          <button type="button" onClick={() => void refetch()}>
            {hasSnapshot
              ? "Dados locais · Tentar atualizar"
              : "Falha ao consultar · Tentar novamente"}
          </button>
        )}
        {usingFallback && !isError && (
          <span className="w-full text-xs opacity-60">
            Últimos dados disponíveis
          </span>
        )}
        {data.map((row) => (
          <a
            key={row.id}
            href={native ? timelineDeepLink(row.id) : timelineUrl(row.id)}
            title={
              usingFallback || isError
                ? "Último pertencimento conhecido"
                : "Pertencimento confirmado pelo X"
            }
            className="inline-flex min-h-7 max-w-full items-center rounded-full border border-[#1d9bf0]/30 px-2 py-0.5 text-xs text-[#1d9bf0]"
            onClick={(e) => {
              if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                e.stopPropagation();
                location.assign(e.currentTarget.href);
              }
            }}
          >
            {row.name}
          </a>
        ))}
      </div>
    </NativePortal>
  );
}
