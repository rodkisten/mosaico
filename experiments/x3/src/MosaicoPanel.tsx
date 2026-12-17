import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useState, useRef } from 'react';
import { accountId } from './list-cache';
import { configureMosaico, hasMosaicoCredential, mosaicoRequest } from './mosaico-client';
import { syncMosaicoList } from './mosaico-sync';
import { executeMosaicoCopy } from './mosaico-operations';
import { exportMosaicoBackup, stageMosaicoBackup } from './mosaico-backup';

type RemoteList = { id: string; name: string; member_count: number };
type Operation = { id: string; status: string; payload: string };
export function MosaicoPanel() {
  const secret = useRef<HTMLInputElement>(null);
  const lock = useRef(false);
  const account = accountId();
  const client = useQueryClient();
  const key = ['mosaico', account] as const;
  const credential = useQuery({
    queryKey: ['mosaico-credential', account],
    queryFn: () => hasMosaicoCredential(account),
    enabled: Boolean(account),
  });
  const query = useQuery({
    queryKey: key,
    enabled: credential.data === true,
    retry: false,
    queryFn: async () => {
      const [lists, operations] = await Promise.all([
        mosaicoRequest<RemoteList[]>(account, 'GET', '/lists'),
        mosaicoRequest<Operation[]>(account, 'GET', '/operations'),
      ]);
      if (account !== accountId()) throw Error('Conta alterada');
      if (!Array.isArray(lists) || !Array.isArray(operations)) throw Error('Resposta inválida');
      return { lists, operations };
    },
  });
  const lists = query.data?.lists ?? [];
  const operations = query.data?.operations ?? [];
  const scroll = useRef<HTMLDivElement>(null);
  const virtual = useVirtualizer({
    count: lists.length,
    getScrollElement: () => scroll.current,
    estimateSize: () => 52,
    overscan: 5,
    getItemKey: (i) => lists[i].id,
  });
  const [listId, setListId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [progress, setProgress] = useState<[number, number]>([0, 0]);
  const refresh = async () => {
    await query.refetch({ throwOnError: true });
  };
  const mutation = useMutation({ mutationFn: (fn: () => Promise<void>) => fn(), retry: false });
  const run = async (fn: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    setProgress([0, 0]);
    try {
      await mutation.mutateAsync(fn);
      setMessage('Concluído');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Falha na operação');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const report = (done: number, total: number) => setProgress([done, total]);
  return (
    <div>
      <h3>Mosaico</h3>
      <p role="status">{credential.isPending ? 'Verificando sessão…' : credential.data ? 'Credencial configurada' : 'Configure sua credencial'}</p>
      {query.isFetching && <p role="status">Carregando listas e operações…</p>}
      {query.error && <p role="alert">{query.error.message}</p>
      <label>
        Credencial privada
        <input ref={secret} type="password" autoComplete="off" />
      </label>
      <button
        className="native-action"
        disabled={busy}
        onClick={() =>
          void run(async () => {
            const token = secret.current?.value ?? '';
            if (secret.current) secret.current.value = '';
            if (account !== accountId()) throw Error('Conta alterada');
            await configureMosaico(account, token);
            client.setQueryData(['mosaico-credential', account], Boolean(token.trim()));
            if (token.trim()) await refresh();
            else {
              client.removeQueries({ queryKey: key, exact: true });
            }
          })
        }
      >
        Salvar credencial
      </button>
      <button className="native-action" disabled={busy} onClick={() => void run(refresh)}>
        Atualizar painel
      </button>
      <label>
        ID da lista
        <input value={listId} onChange={(e) => setListId(e.target.value)} inputMode="numeric" />
      </label>
      <button
        className="native-action"
        disabled={busy || !/^\d+$/.test(listId)}
        onClick={() =>
          void run(async () => {
            await syncMosaicoList(listId, report, AbortSignal.timeout(180000));
            await refresh();
          })
        }
      >
        Sincronizar lista completa
      </button>
      <p role="status">
        {busy ? 'Processando… ' : ''}
        {message}
      </p>
      {progress[1] > 0 && <progress value={progress[0]} max={progress[1]} />}
      <h3>Listas remotas</h3>
      <div ref={scroll} style={{ maxHeight: 320, overflow: 'auto' }}>
        <div style={{ height: virtual.getTotalSize(), position: 'relative' }}>
          {virtual.getVirtualItems().map((row) => {
            const l = lists[row.index];
            return (
              <div
                key={row.key}
                data-index={row.index}
                ref={virtual.measureElement}
                className="list-row"
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  transform: 'translateY(' + row.start + 'px)',
                }}
              >
                <button disabled={busy} onClick={() => setListId(l.id)}>
                  {l.name}
                </button>
                <small>{l.member_count} membros</small>
              </div>
            );
          })}
        </div>
      </div>
      <h3>Operações</h3>
      {operations.map((o) => (
        <div className="list-row" key={o.id}>
          <small>
            {o.id} · {o.status}
          </small>
          {o.status === 'pending' && (
            <button
              className="native-action"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await executeMosaicoCopy(o.id, report, AbortSignal.timeout(300000));
                  await refresh();
                })
              }
            >
              Executar cópia
            </button>
          )}
        </div>
      ))}
      <button
        className="native-action"
        disabled={busy}
        onClick={() =>
          void run(async () => {
            const url = URL.createObjectURL(await exportMosaicoBackup());
            const a = document.createElement('a');
            a.href = url;
            a.download = 'mosaico-lists.json';
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          })
        }
      >
        Exportar backup
      </button>
      <label>
        Prévia de importação
        <input
          type="file"
          accept=".json,application/json"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file)
              void run(async () => {
                const preview = await stageMosaicoBackup(JSON.parse(await file.text()));
                report(preview.members.length, preview.members.length);
              });
          }}
        />
      </label>
    </div>
  );
}
