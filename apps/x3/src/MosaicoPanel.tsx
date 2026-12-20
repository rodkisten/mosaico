import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { accountId, read, type List } from "./list-cache";
import { mosaicoListCatalog } from "./list-api";
import {
  configureMosaico,
  validateMosaicoCredential,
  hasMosaicoCredential,
  mosaicoPages,
} from "./mosaico-client";
import { executeMosaicoCopy } from "./mosaico-operations";
import {
  exportMosaicoBackup,
  stageMosaicoBackup,
  importMosaicoBackup,
  downloadMosaicoBackup,
  shareMosaicoBackup,
} from "./mosaico-backup";
import {
  readSyncState,
  readSyncPreferences,
  setSyncPreferences,
  runMosaicoSync,
  syncEvent,
  type SyncState,
  type SyncPreferences,
} from "./mosaico-coordinator";
import { FeatureToggle } from "./ListPanel";
import { snapshot } from "./debug";

function ListTrace({
  id,
  events,
}: {
  id: string;
  events: ReturnType<typeof snapshot>;
}) {
  const matching = events.filter(
    (e) => e.feature === "mosaico-trace" && e.detail.startsWith(id + " · "),
  );
  const latest = matching[0];
  const trace = latest
    ? matching.filter((e) => e.query === latest.query).reverse()
    : [];
  return (
    <details className="xthree:mt-2 xthree:rounded-xl xthree:border xthree:border-current/10 xthree:p-2">
      <summary className="xthree:cursor-pointer xthree:text-sm">
        Diagnóstico · {latest?.status ?? "Sem trace nesta sessão"}
      </summary>
      {latest && (
        <small className="xthree:opacity-60">
          Trace {latest.query.slice(0, 8)}
        </small>
      )}
      <ol className="xthree:mt-2 xthree:space-y-2 xthree:border-l xthree:border-current/20 xthree:pl-3">
        {trace.map((e, i) => (
          <li key={i} className="xthree:break-all">
            <strong
              className={e.status === "error" ? "xthree:text-red-500" : ""}
            >
              {e.status}
            </strong>
            <small className="xthree:block">
              {e.detail.slice(id.length + 3)}
            </small>
            <small className="xthree:opacity-60">
              {new Date(e.time).toLocaleTimeString()}
            </small>
          </li>
        ))}
      </ol>
    </details>
  );
}

type RemoteList = {
  id: string;
  name: string;
  member_count: number;
  image_url?: string;
  owner_profile?: string;
  owner_id?: string;
  refreshed_at?: string | number | null;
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
const action = "native-action xthree:min-h-11 xthree:font-semibold";
export function MosaicoPanel() {
  const account = accountId();
  const [events, setEvents] = useState(snapshot);
  useEffect(() => {
    const timer = window.setInterval(() => setEvents(snapshot()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const [token, setToken] = useState("");
  const [connection, setConnection] = useState("Verificando…");
  const [connected, setConnected] = useState(false);
  const [lists, setLists] = useState<List[]>([]);
  const [remote, setRemote] = useState<RemoteList[]>([]);
  const [operations, setOperations] = useState<Operation[]>([]);
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const queryClient = useQueryClient();
  const lastRemoteRefresh = useRef<number | null>(null);
  const syncKey = ["mosaico-sync-state", account];
  const { data: state } = useQuery({
    queryKey: syncKey,
    queryFn: () => readSyncState(account),
    enabled: Boolean(account),
    refetchInterval: 5000,
  });
  const { data: audits } = useQuery({
    queryKey: [
      "mosaico-audits",
      account,
      lists.map((l) => l.id),
      state?.lastSuccess,
    ],
    enabled: Boolean(account) && lists.length > 0,
    queryFn: async () =>
      Object.fromEntries(
        await Promise.all(
          lists.map(
            async (l) =>
              [
                l.id,
                await read<{
                  available: boolean;
                  added?: number;
                  removed?: number;
                  retained?: number;
                  at: number;
                } | null>("mosaico:audit:" + l.id, null, account),
              ] as const,
          ),
        ),
      ),
  });
  const [prefs, setPrefs] = useState<SyncPreferences>({
    enabled: false,
    intervalMinutes: 15,
  });
  const [progress, setProgress] = useState<[number, number]>([0, 0]);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<{
    raw: unknown;
    count: number;
  } | null>(null);
  const refresh = async () => {
    setConnected(false);
    if (!account || !(await hasMosaicoCredential(account))) {
      setConnection("Não conectado");
      setRemote([]);
      setOperations([]);
      return;
    }
    try {
      await validateMosaicoCredential(account);
      setConnected(true);
      setConnection("Conectado");
      const [catalog, ops] = await Promise.all([
        mosaicoPages<RemoteList>(account, "/lists"),
        mosaicoPages<Operation>(account, "/operations"),
      ]);
      if (account !== accountId()) throw Error("Conta alterada");
      setRemote(catalog);
      setOperations(ops);
    } catch (error) {
      setConnected(false);
      setConnection(error instanceof Error ? error.message : "Indisponível");
    }
  };
  useEffect(() => {
    void refresh();
    void mosaicoListCatalog(AbortSignal.timeout(60000))
      .then((items) => {
        if (account === accountId()) setLists(items);
      })
      .catch((error) => setMessage("Catálogo: " + String(error)));
    void readSyncPreferences(account).then(setPrefs);
    const listener = (event: Event) => {
      const detail = (
        event as CustomEvent<{ account: string; state: SyncState }>
      ).detail;
      if (detail.account === account)
        queryClient.setQueryData<SyncState>(
          ["mosaico-sync-state", account],
          detail.state,
        );
    };
    window.addEventListener(syncEvent, listener);
    return () => {
      window.removeEventListener(syncEvent, listener);
    };
  }, [account]);
  useEffect(() => {
    if (
      !account ||
      !connected ||
      !state?.lastSuccess ||
      state.lastSuccess === lastRemoteRefresh.current
    )
      return;
    const timestamp = state.lastSuccess;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void mosaicoPages<RemoteList>(account, "/lists")
        .then((items) => {
          if (cancelled || account !== accountId()) return;
          setRemote(items);
          lastRemoteRefresh.current = timestamp;
        })
        .catch((error) => {
          if (!cancelled)
            setMessage("Atualização do catálogo remoto: " + String(error));
        });
    }, 500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [account, connected, state?.lastSuccess]);
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setMessage("");
    setProgress([0, 0]);
    try {
      await fn();
      setMessage("Concluído");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Falha");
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
  const pending = new Set(state?.pending ?? []);
  const visible = lists.filter((l) =>
    l.name.toLowerCase().includes(filter.toLowerCase()),
  );
  return (
    <div className="xthree:flex xthree:flex-col xthree:gap-4">
      <div className="xthree:rounded-2xl xthree:border xthree:border-[#71767b55] xthree:p-4">
        <h3>Mosaico Cloud</h3>
        <p role="status">
          {connected ? "●" : "○"} {connection}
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
                setToken("");
                await refresh();
              })
            }
          >
            Conectar
          </button>
          <button
            className={action}
            disabled={busy}
            onClick={() => void run(refresh)}
          >
            Verificar
          </button>
          <button
            className={action}
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await configureMosaico(account, "");
                setToken("");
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
          aria-label="Intervalo de sincronização"
          value={prefs.intervalMinutes}
          disabled={busy}
          onChange={(e) =>
            void updatePrefs({
              ...prefs,
              intervalMinutes: Number(e.target.value),
            })
          }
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
          ? "Última sincronização: " +
            new Date(state.lastSuccess).toLocaleString()
          : "Nenhuma sincronização concluída"}
      </p>
      <section
        className="xthree:rounded-2xl xthree:border xthree:border-current/15 xthree:p-4 xthree:flex xthree:flex-col xthree:gap-2"
        aria-live="polite"
      >
        <strong>
          {state?.current
            ? "Sincronizando"
            : state?.error
              ? "Sincronização interrompida"
              : state?.pending.length
                ? "Na fila"
                : "Sem pendências"}
        </strong>
        {state?.current && (
          <small>
            {lists.find((list) => list.id === state.current)?.name ??
              state.current}
          </small>
        )}
        {state && state.total > 0 && (
          <>
            <progress
              className="xthree:w-full xthree:accent-[#1d9bf0]"
              value={state.done}
              max={state.total}
            />
            <small>
              {state.done}/{state.total} membros ·{" "}
              {Math.min(100, Math.round((100 * state.done) / state.total))}%
            </small>
          </>
        )}
        {state?.current && !state.total && (
          <progress className="xthree:w-full" />
        )}
        <small>{state?.pending.length ?? 0} listas pendentes</small>
        {state?.error && (
          <p role="alert" className="xthree:text-red-500">
            {state.error}
          </p>
        )}
        {state?.retryAt && state.retryAt > Date.now() ? (
          <small>
            Nova tentativa automática após{" "}
            {new Date(state.retryAt).toLocaleTimeString()} ·{" "}
            {state.failures ?? 0} falhas
          </small>
        ) : null}
      </section>
      <button
        className={action}
        disabled={busy || !connected || Boolean(state?.current)}
        onClick={() => void sync()}
      >
        Sincronizar todas
      </button>
      {state?.pending.length ? (
        <button
          className={action}
          disabled={busy || !connected}
          onClick={() => void sync([])}
        >
          Retomar pendências
        </button>
      ) : null}
      <section className="xthree:grid xthree:grid-cols-3 xthree:gap-2">
        {[
          ["Na nuvem", remote.length],
          ["Pendentes", pending.size],
          ["Com falhas", Object.keys(state?.listErrors ?? {}).length],
        ].map(([label, count]) => (
          <div
            key={label}
            className="xthree:rounded-xl xthree:bg-current/5 xthree:p-3"
          >
            <strong className="xthree:block xthree:text-2xl">{count}</strong>
            <small>{label}</small>
          </div>
        ))}
      </section>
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
        const active = state?.current === l.id;
        const error = state?.listErrors?.[l.id];
        const artwork = l.image ?? cloud?.image_url;
        return (
          <div key={l.id} className="list-row xthree:items-center">
            {artwork && (
              <img
                src={artwork}
                alt=""
                className="xthree:size-12 xthree:rounded-xl xthree:object-cover"
              />
            )}
            <div className="xthree:flex-1 xthree:min-w-0">
              <strong>{l.name}</strong>
              <small>
                {l.ownerId === account && l.ownership === "owned"
                  ? "Lista própria"
                  : l.ownerHandle
                    ? "@" + l.ownerHandle
                    : "Propriedade não confirmada"}{" "}
                ·{" "}
                {l.memberCount === undefined
                  ? "X: contagem indisponível"
                  : "X: " + l.memberCount + " membros"}{" "}
                · {cloud ? "Nuvem: " + cloud.member_count : "Não sincronizada"}
              </small>
              <small
                role="status"
                className={error ? "xthree:text-red-500" : "xthree:opacity-70"}
              >
                {active
                  ? "Sincronizando"
                  : error
                    ? "Falha · " + error
                    : pending.has(l.id)
                      ? "Na fila"
                      : cloud
                        ? cloud.refreshed_at
                          ? "Snapshot registrado na nuvem"
                          : "Cadastro na nuvem · snapshot não confirmado"
                        : "Aguardando primeira sincronização"}
              </small>
              {(active || error || pending.has(l.id)) && (
                <ListTrace id={l.id} events={events} />
              )}
              {audits?.[l.id]?.available && (
                <small className="xthree:block xthree:opacity-70">
                  Última auditoria: +{audits[l.id]?.added} / −
                  {audits[l.id]?.removed} · {audits[l.id]?.retained} mantidos ·{" "}
                  {new Date(audits[l.id]!.at).toLocaleString()}
                </small>
              )}
              {active && (
                <progress
                  className="xthree:w-full xthree:accent-[#1d9bf0]"
                  value={state.total > 0 ? state.done : undefined}
                  max={state.total || 1}
                />
              )}
            </div>
            <button
              className={action}
              disabled={
                busy ||
                !connected ||
                Boolean(state?.current) ||
                l.ownerId !== account ||
                l.ownership !== "owned"
              }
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
              {o.completed_count ?? 0} concluídos · {o.failed_count ?? 0} falhas
              · {o.attempts ?? 0}
              /5 tentativas
            </small>
            {o.detail && <small>{o.detail}</small>}
          </div>
          {(o.status === "pending" ||
            (o.status === "running" && (o.lease_until ?? 0) <= Date.now())) && (
            <button
              className={action}
              disabled={busy || !connected}
              onClick={() =>
                void run(async () => {
                  await executeMosaicoCopy(
                    o.id,
                    report,
                    AbortSignal.timeout(300000),
                  );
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
              new File([await exportMosaicoBackup()], "mosaico-lists.json", {
                type: "application/json",
              }),
            );
          })
        }
      >
        Preparar exportação
      </button>
      {file && (
        <div className="xthree:flex xthree:gap-2">
          <button
            className={action}
            onClick={() => downloadMosaicoBackup(file)}
          >
            Baixar
          </button>
          <button
            className={action}
            onClick={() => void run(() => shareMosaicoBackup(file))}
          >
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
          e.target.value = "";
          if (selected)
            void run(async () => {
              setPreview(null);
              const raw: unknown = JSON.parse(await selected.text());
              const parsed = await stageMosaicoBackup(raw);
              setPreview({
                raw,
                count: parsed.lists.length + parsed.members.length,
              });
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
      <p role="status">{busy ? "Processando…" : message}</p>
    </div>
  );
}
