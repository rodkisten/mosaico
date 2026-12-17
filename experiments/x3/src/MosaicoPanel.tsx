import { useEffect, useState } from 'react';
import { accountId, type List } from './list-cache';
import { relayLists } from './list-api';
import {
  configureMosaico,
  validateMosaicoCredential,
  hasMosaicoCredential,
  mosaicoPages,
} from './mosaico-client';
import { executeMosaicoCopy } from './mosaico-operations';
import {
  exportMosaicoBackup,
  stageMosaicoBackup,
  importMosaicoBackup,
  downloadMosaicoBackup,
  shareMosaicoBackup,
} from './mosaico-backup';
import {
  readSyncState,
  readSyncPreferences,
  setSyncPreferences,
  runMosaicoSync,
  syncEvent,
  type SyncState,
  type SyncPreferences,
} from './mosaico-coordinator';
import { FeatureToggle } from './ListPanel';

type RemoteList = {
  id: string;
  name: string;
  member_count: number;
  image_url?: string;
  owner_profile?: string;
  owner_id?: string;
};
type Operation = {
  id: string;
  status: string;
  lease_until?: number;
  attempts?: number;
  completed_count?: number;
  failed_count?: number;
  detail?: string;
};
const action = 'native-action xthree:min-h-11 xthree:font-semibold';
export function MosaicoPanel() {
  const account = accountId();
  const [token, setToken] = useState('');
  const [connection, setConnection] = useState('Verificando…');
  const [connected, setConnected] = useState(false);
  const [lists, setLists] = useState<List[]>([]);
  const [remote, setRemote] = useState<RemoteList[]>([]);
  const [operations, setOperations] = useState<Operation[]>([]);
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [state, setState] = useState<SyncState | null>(null);
  const [prefs, setPrefs] = useState<SyncPreferences>({ enabled: false, intervalMinutes: 15 });
  const [progress, setProgress] = useState<[number, number]>([0, 0]);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<{ raw: unknown; count: number } | null>(null);
  const refresh = async () => {
    setConnected(false);
    if (!account || !(await hasMosaicoCredential(account))) {
      setConnection('Não conectado');
      setRemote([]);
      setOperations([]);
      return;
    }
    try {
      await validateMosaicoCredential(account);
      setConnected(true);
      setConnection('Conectado');
      const [catalog, ops] = await Promise.all([
        mosaicoPages<RemoteList>(account, '/lists'),
        mosaicoPages<Operation>(account, '/operations'),
      ]);
      if (account !== accountId()) throw Error('Conta alterada');
      setRemote(catalog);
      setOperations(ops);
    } catch (error) {
      setConnected(false);
      setConnection(error instanceof Error ? error.message : 'Indisponível');
    }
  };
  useEffect(() => {
    void refresh();
    void relayLists(AbortSignal.timeout(60000))
      .then(setLists)
      .catch(() => {});
    void readSyncState(account).then(setState);
    void readSyncPreferences(account).then(setPrefs);
    const listener = (event: Event) => {
      const detail = (event as CustomEvent<{ account: string; state: SyncState }>).detail;
      if (detail.account === account) setState(detail.state);
    };
    window.addEventListener(syncEvent, listener);
    const timer = window.setInterval(() => {
      void readSyncState(account).then(setState);
    }, 5000);
    return () => {
      window.removeEventListener(syncEvent, listener);
      window.clearInterval(timer);
    };
  }, [account]);
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setMessage('');
    setProgress([0, 0]);
    try {
      await fn();
      setMessage('Concluído');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Falha');
    } finally {
      setBusy(false);
    }
  };
  const report = (done: number, total: number) => setProgress([done, total]);
  const sync = (ids?: string[]) =>
    run(async () => {
      await runMosaicoSync(ids);
      await refresh();
    });
  const updatePrefs = (next: SyncPreferences) =>
    run(async () => {
      await setSyncPreferences(next);
      setPrefs(next);
    });
  const catalog = new Map(remote.map((l) => [l.id, l]));
  const visible = lists.filter((l) => l.name.toLowerCase().includes(filter.toLowerCase()));
  return (
    <div className="xthree:flex xthree:flex-col xthree:gap-4">
      <div className="xthree:rounded-2xl xthree:border xthree:border-[#71767b55] xthree:p-4">
        <h3>Mosaico Cloud</h3>
        <p role="status">
          {connected ? '●' : '○'} {connection}
        </p>
        <input
          aria-label="Credencial privada"
          type="password"
          autoComplete="off"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="Credencial privada"
          className="xthree:w-full xthree:rounded-xl xthree:border xthree:p-3 xthree:bg-transparent"
        />
        <div className="xthree:flex xthree:flex-wrap xthree:gap-2">
          <button
            className={action}
            disabled={busy || !token.trim()}
            onClick={() =>
              void run(async () => {
                await validateMosaicoCredential(account, token.trim());
                await configureMosaico(account, token);
                setToken('');
                await refresh();
              })
            }
          >
            Conectar
          </button>
          <button className={action} disabled={busy} onClick={() => void run(refresh)}>
            Verificar
          </button>
          <button
            className={action}
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await configureMosaico(account, '');
                setToken('');
                await refresh();
              })
            }
          >
            Desconectar
          </button>
        </div>
      </div>
      <FeatureToggle
        title="Sincronização automática"
        description="Sincronizar listas em segundo plano"
        checked={prefs.enabled}
        onChange={(enabled) => void updatePrefs({ ...prefs, enabled })}
      />
      <label>
        Intervalo
        <select
          value={prefs.intervalMinutes}
          disabled={busy}
          onChange={(e) => void updatePrefs({ ...prefs, intervalMinutes: Number(e.target.value) })}
        >
          {[5, 15, 30, 60, 120].map((n) => (
            <option key={n} value={n}>
              {n} min
            </option>
          ))}
        </select>
      </label>
      <p role="status">
        {state?.lastSuccess
          ? 'Última sincronização: ' + new Date(state.lastSuccess).toLocaleString()
          : 'Nenhuma sincronização concluída'}
      </p>
      {state?.error && <p role="alert">{state.error}</p>}
      {state?.pending.length ? <p>{state.pending.length} listas pendentes</p> : null}
      {state && state.total > 0 && <progress value={state.done} max={state.total} />}
      <button className={action} disabled={busy || !connected} onClick={() => void sync()}>
        Sincronizar todas
      </button>
      {state?.pending.length ? (
        <button className={action} disabled={busy || !connected} onClick={() => void sync([])}>
          Retomar pendências
        </button>
      ) : null}
      <h3>Suas listas</h3>
      <input
        aria-label="Buscar listas"
        placeholder="Buscar listas"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        className="xthree:w-full xthree:rounded-xl xthree:border xthree:p-3 xthree:bg-transparent"
      />
      {visible.map((l) => {
        const cloud = catalog.get(l.id);
        return (
          <div key={l.id} className="list-row xthree:items-center">
            {l.image && (
              <img
                src={l.image}
                alt=""
                className="xthree:size-12 xthree:rounded-xl xthree:object-cover"
              />
            )}
            <div className="xthree:flex-1 xthree:min-w-0">
              <strong>{l.name}</strong>
              <small>
                {l.ownerHandle ? '@' + l.ownerHandle : 'Proprietário não identificado'} ·{' '}
                {cloud ? cloud.member_count + ' membros na nuvem' : 'Não sincronizada'}
              </small>
            </div>
            <button
              className={action}
              disabled={busy || !connected || !l.ownerId}
              onClick={() => void sync([l.id])}
            >
              Sync
            </button>
          </div>
        );
      })}
      <h3>Operações</h3>
      {operations.map((o) => (
        <div key={o.id} className="list-row">
          <div>
            <strong>{o.status}</strong>
            <small>
              {o.completed_count ?? 0} concluídos · {o.failed_count ?? 0} falhas · {o.attempts ?? 0}
              /5 tentativas
            </small>
            {o.detail && <small>{o.detail}</small>}
          </div>
          {(o.status === 'pending' ||
            (o.status === 'running' && (o.lease_until ?? 0) <= Date.now())) && (
            <button
              className={action}
              disabled={busy || !connected}
              onClick={() =>
                void run(async () => {
                  await executeMosaicoCopy(o.id, report, AbortSignal.timeout(300000));
                  await refresh();
                })
              }
            >
              Executar / retomar
            </button>
          )}
        </div>
      ))}
      <h3>Backups</h3>
      <button
        className={action}
        disabled={busy || !connected}
        onClick={() =>
          void run(async () => {
            setFile(
              new File([await exportMosaicoBackup()], 'mosaico-lists.json', {
                type: 'application/json',
              }),
            );
          })
        }
      >
        Preparar exportação
      </button>
      {file && (
        <div className="xthree:flex xthree:gap-2">
          <button className={action} onClick={() => downloadMosaicoBackup(file)}>
            Baixar
          </button>
          <button className={action} onClick={() => void run(() => shareMosaicoBackup(file))}>
            Compartilhar
          </button>
        </div>
      )}
      <input
        aria-label="Importar backup"
        type="file"
        accept=".json,application/json"
        disabled={busy}
        onChange={(e) => {
          const selected = e.target.files?.[0];
          e.target.value = '';
          if (selected)
            void run(async () => {
              setPreview(null);
              const raw: unknown = JSON.parse(await selected.text());
              const parsed = await stageMosaicoBackup(raw);
              setPreview({ raw, count: parsed.lists.length + parsed.members.length });
            });
        }}
      />
      {preview && (
        <button
          className={action}
          disabled={busy || !connected}
          onClick={() =>
            void run(async () => {
              await importMosaicoBackup(preview.raw, report);
              setPreview(null);
              await refresh();
            })
          }
        >
          Importar {preview.count} registros
        </button>
      )}
      {progress[1] > 0 && <progress value={progress[0]} max={progress[1]} />}
      <p role="status">{busy ? 'Processando…' : message}</p>
    </div>
  );
}
