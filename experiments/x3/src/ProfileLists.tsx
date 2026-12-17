import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { accountId, save } from './list-cache';
import { profileMemberships } from './list-api';
import { NativePortal, useNativeLocation } from './native-portal';
import { timelineUrl } from './timeline';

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
    .split('?')[0]
    .match(
      /^\/([a-z0-9_]{1,15})(?:\/(?:media|with_replies|highlights|articles|reposts|likes))?\/?$/i,
    )?.[1];
  const account = accountId();
  const client = useQueryClient();
  const reserved = new Set([
    'home',
    'explore',
    'search',
    'notifications',
    'messages',
    'settings',
    'compose',
    'i',
    'bookmarks',
    'lists',
    'premium',
    'grok',
  ]);
  const active = Boolean(enabled && account && handle && !reserved.has(handle.toLowerCase()));
  const {
    data = [],
    isFetching,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['profile-memberships', account, handle],
    enabled: active,
    staleTime: 60000,
    queryFn: async ({ signal }) => {
      if (!handle || account !== accountId()) throw Error('Sessão alterada');
      const lists = await profileMemberships(handle, signal);
      if (account !== accountId()) throw Error('Conta alterada');
      await save('profile-memberships:' + handle.toLowerCase(), lists, account).catch(() => {});
      return lists;
    },
  });
  useEffect(() => {
    const update = () => {
      void client.invalidateQueries({ queryKey: ['profile-memberships', account] });
    };
    document.addEventListener('x3:membership-changed', update);
    window.addEventListener('x3:add-to-list', update);
    window.addEventListener('x3:remove-from-list', update);
    return () => {
      document.removeEventListener('x3:membership-changed', update);
      window.removeEventListener('x3:add-to-list', update);
      window.removeEventListener('x3:remove-from-list', update);
    };
  }, [client, account]);
  return (
    <NativePortal
      enabled={active}
      selector={`a[href="/${handle}/following" i]:not(article *):not([role="article"] *), a[href="/${handle}/following/" i]:not(article *), [data-testid="primaryColumn"] [data-testid="UserName"]:not(article *), [data-testid="UserDescription"]:not(article *)`}
      name="profile-lists"
    >
      <div
        aria-label="Nas minhas listas"
        className="xthree:flex xthree:flex-wrap xthree:gap-1.5 xthree:py-2"
      >
        <div className="xthree:w-full xthree:text-xs xthree:font-semibold">
          Nas minhas listas · {isFetching ? 'Atualizando…' : data.length}{' '}
          {handle && (
            <button
              type="button"
              className="xthree:ml-2 xthree:text-[#1d9bf0]"
              onClick={() => open(handle)}
            >
              Gerenciar listas
            </button>
          )}
        </div>
        {isError && (
          <button type="button" onClick={() => void refetch()}>
            Falha ao consultar · Tentar novamente
          </button>
        )}
        {!isFetching && !isError && !data.length && <small>Nenhuma lista própria</small>}
        {data.map((row) => (
          <a
            key={row.id}
            href={native ? '/i/lists/' + row.id : timelineUrl(row.id)}
            title="Pertencimento confirmado pelo X"
            className="xthree:rounded-full xthree:border xthree:border-[#1d9bf0]/40 xthree:px-2.5 xthree:py-1 xthree:text-xs xthree:text-[#1d9bf0]"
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
