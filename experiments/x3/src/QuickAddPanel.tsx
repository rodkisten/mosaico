import { useVirtualizer } from '@tanstack/react-virtual';
import { useEffect, useState, useRef } from 'react';
import { accountId, read, save, type List } from './list-cache';
import { frecency } from './frecency';
import { rememberMembership } from './profile-lists';
import { confirmListUsage, readUsage, type UsageMap } from './frecency-store';
import { resolveUser, addMember, removeMember, profileListSlots } from './list-api';

export function QuickAddPanel({ handle, onClose }: { handle: string; onClose: () => void }) {
  const [lists, setLists] = useState<List[]>([]);
  const [existing, setExisting] = useState<string[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const selectionKey = 'quick-add-selection:' + handle.toLowerCase();
  const [selectionReady, setSelectionReady] = useState(false);
  const [selectionError, setSelectionError] = useState('');
  useEffect(() => {
    if (!selectionReady || !owner.current || owner.current !== accountId()) return;
    const account = owner.current;
    void save(selectionKey, selected, account).catch((error) => setSelectionError(String(error)));
  }, [selectionKey, selected, selectionReady]);
  const [usage, setUsage] = useState<UsageMap>({});
  const [rankClock, setRankClock] = useState(0);
  const [recent, setRecent] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('Carregando listas…');
  const [busy, setBusy] = useState(true);
  const [retry, setRetry] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const [completed, setCompleted] = useState<string[]>([]);
  const [progress, setProgress] = useState({ done: 0, total: 0 });

  const controller = useRef<AbortController | null>(null);
  const submitting = useRef(false);
  const owner = useRef('');

  useEffect(() => {
    const c = new AbortController();
    controller.current = c;

    const account = accountId();
    owner.current = account;

    setLists([]);
    setExisting([]);
    setLoadFailed(false);
    setSelectionReady(false);
    setSelected([]);
    setCompleted([]);
    setRecent('');
    setUsage({});
    setRankClock(Date.now());
    setQuery('');
    setProgress({ done: 0, total: 0 });
    setBusy(true);
    setStatus('Confirmando suas listas…');

    void (async () => {
      try {
        if (!account) throw Error('Sessão indisponível');

        const signal = AbortSignal.any([c.signal, AbortSignal.timeout(60000)]);

        const cached = await read<List[]>('confirmed-owned-lists', [], account).catch(() => []);
        if (c.signal.aborted || account !== accountId()) return;
        setLists(cached);
        const { lists: own, memberships } = await profileListSlots(handle, signal);
        if (!own.length && cached.length)
          throw Error('Consulta retornou zero listas; cache preservado');
        if (c.signal.aborted || account !== accountId()) return;
        setExisting(memberships.map((list) => list.id));
        await save('confirmed-owned-lists', own, account).catch(() => {});
        const last = await read('recent-list', '', account);
        const history = await readUsage(account);

        if (c.signal.aborted || account !== accountId()) return;

        const draft = await read<string[]>(selectionKey, [], account);
        if (c.signal.aborted || account !== accountId()) return;
        setSelected(draft.filter((id) => own.some((list) => list.id === id)));
        setSelectionReady(true);
        setLists(own);
        setUsage(history);
        setRecent(own.some((l) => l.id === last) ? last : '');
        setStatus(own.length ? '' : 'Nenhuma lista própria confirmada');
      } catch (error) {
        if (!c.signal.aborted) {
          setLoadFailed(true);
          setStatus('Não foi possível atualizar suas listas: ' + String(error));
        }
      } finally {
        if (!c.signal.aborted) setBusy(false);
      }
    })();

    return () => c.abort();
  }, [handle, retry]);

  async function submit(destinations = selected, removing = false) {
    if (busy || loadFailed || submitting.current || !destinations.length) return;

    const account = accountId();
    const c = controller.current;

    if (!account || account !== owner.current || !c || c.signal.aborted) {
      setStatus('Conta alterada. Reabra o painel.');
      return;
    }

    const targets = [...new Set(destinations)].filter((id) =>
      removing ? existing.includes(id) : !existing.includes(id) && !completed.includes(id),
    );

    if (!targets.length) return;

    submitting.current = true;
    setBusy(true);
    setProgress({ done: 0, total: targets.length });

    let done = 0;

    try {
      const signal = AbortSignal.any([c.signal, AbortSignal.timeout(60000)]);

      setStatus('Verificando destinos…');

      const { lists: own, memberships } = await profileListSlots(handle, signal);
      const current = new Set(memberships.map((list) => list.id));
      if (targets.some((id) => (removing ? !current.has(id) : current.has(id))))
        throw Error('Pertencimento alterado. Atualize o painel antes de repetir.');

      if (targets.some((id) => !own.some((l) => l.id === id)))
        throw Error('Destino não confirmado');

      const user = await resolveUser(handle, signal);

      for (const id of targets) {
        signal.throwIfAborted();
        if (account !== accountId()) throw Error('Conta alterada');

        setStatus(
          (removing ? 'Removendo' : 'Adicionando') +
            ' · aguardando fila e confirmação do X · ' +
            (done + 1) +
            '/' +
            targets.length,
        );

        if (removing) await removeMember(id, user, signal);
        else await addMember(id, user, signal);
        setExisting((old) =>
          removing ? old.filter((value) => value !== id) : [...new Set([...old, id])],
        );

        done++;

        if (c.signal.aborted || account !== accountId())
          throw Error('Sessão alterada após inclusão');

        setCompleted((old) =>
          removing ? old.filter((value) => value !== id) : [...new Set([...old, id])],
        );
        setSelected((old) => old.filter((value) => value !== id));
        setProgress({ done, total: targets.length });

        if (!removing) {
          await confirmListUsage(id, account);
          await rememberMembership(account, handle, user, id);
          setRecent(id);
        }
        document.dispatchEvent(new Event('x3:membership-changed'));
      }

      setStatus(done + (removing ? ' remoções confirmadas' : ' inclusões confirmadas'));
    } catch (error) {
      if (!c.signal.aborted) setStatus(done + ' operações confirmadas. ' + String(error));
    } finally {
      submitting.current = false;
      if (!c.signal.aborted) setBusy(false);
    }
  }

  const filtered = lists
    .filter(
      (l) =>
        l.name.toLowerCase().includes(query.trim().toLowerCase()) || l.id.includes(query.trim()),
    )
    .sort((a, b) => {
      return (
        frecency(usage[b.id], rankClock) - frecency(usage[a.id], rankClock) ||
        (usage[b.id]?.lastUsed ?? 0) - (usage[a.id]?.lastUsed ?? 0) ||
        a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base', numeric: true }) ||
        a.id.localeCompare(b.id)
      );
    });

  const scrollRef = useRef<HTMLDivElement>(null);
  const virtual = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 72,
    overscan: 6,
    getItemKey: (i) => filtered[i].id,
  });
  const last = lists.find((l) => l.id === recent);

  return (
    <div className="xthree:flex xthree:flex-col xthree:gap-3">
      <div className="xthree:flex xthree:items-center xthree:justify-between">
        <div>
          <small>Adicionar a listas</small>
          <h3>@{handle}</h3>
        </div>
        <button onClick={onClose} aria-label="Voltar">
          ×
        </button>
      </div>

      {last && !existing.includes(last.id) && !completed.includes(last.id) && (
        <button
          disabled={busy || loadFailed}
          onClick={() => void submit([last.id])}
          className="xthree:flex xthree:flex-col xthree:gap-1 xthree:rounded-2xl xthree:border xthree:border-[#1d9bf0]/30 xthree:bg-[#1d9bf0]/10 xthree:p-4 xthree:text-left xthree:disabled:opacity-50"
        >
          <small>⚡ Última lista utilizada</small>
          <strong>{last.name}</strong>
          <small>Adicionar em um toque →</small>
        </button>
      )}

      <input
        type="search"
        aria-label="Buscar listas"
        placeholder="Buscar suas listas…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="xthree:w-full xthree:rounded-full xthree:border xthree:border-current/20 xthree:bg-transparent xthree:px-4 xthree:py-3"
      />

      <div className="xthree:flex xthree:items-center xthree:justify-between">
        <small>
          {filtered.length} listas · {existing.length} vinculadas
        </small>
        <small>Salvamento automático</small>
      </div>

      {selectionError && <small role="alert">Falha ao salvar seleção: {selectionError}</small>}
      {status && (
        <small role="status" aria-live="polite">
          {status}
        </small>
      )}

      {progress.total > 0 && (
        <div role="status" className="xthree:flex xthree:flex-col xthree:gap-2">
          <div className="xthree:h-1.5 xthree:overflow-hidden xthree:rounded-full xthree:bg-current/10">
            {busy ? (
              <div className="xthree:h-full xthree:w-1/3 xthree:animate-pulse xthree:rounded-full xthree:bg-[#1d9bf0]" />
            ) : (
              <div
                className="xthree:h-full xthree:rounded-full xthree:bg-[#1d9bf0]"
                style={{ width: (100 * progress.done) / progress.total + '%' }}
              />
            )}
          </div>
          <small>
            {progress.done}/{progress.total} confirmadas pelo X
          </small>
        </div>
      )}

      <div ref={scrollRef} className="xthree:max-h-[45vh] xthree:overflow-y-auto">
        <div style={{ height: virtual.getTotalSize(), position: 'relative' }}>
          {virtual.getVirtualItems().map((item) => {
            const l = filtered[item.index];
            const done = existing.includes(l.id);

            return (
              <label
                key={l.id}
                ref={virtual.measureElement}
                data-index={item.index}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  transform: `translateY(${item.start}px)`,
                }}
                className="xthree:flex xthree:items-center xthree:justify-between xthree:gap-3 xthree:rounded-xl xthree:border xthree:border-current/10 xthree:p-3"
              >
                <span className="xthree:flex xthree:min-w-0 xthree:items-center xthree:gap-3">
                  {l.image ? (
                    <img
                      src={l.image}
                      alt=""
                      loading="lazy"
                      className="xthree:size-12 xthree:shrink-0 xthree:rounded-lg xthree:object-cover"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="xthree:flex xthree:size-12 xthree:shrink-0 xthree:items-center xthree:justify-center xthree:rounded-lg xthree:bg-current/10"
                    >
                      ☷
                    </span>
                  )}
                  <span>
                    <strong>{l.name}</strong>
                    {done ? (
                      <small>✓ Já está nesta lista</small>
                    ) : l.id === recent ? (
                      <small>Usada recentemente</small>
                    ) : (usage[l.id]?.count ?? 0) > 1 ? (
                      <small>Usada {usage[l.id].count} vezes</small>
                    ) : null}
                  </span>
                </span>

                <input
                  type="checkbox"
                  disabled={busy || loadFailed || !selectionReady}
                  checked={done}
                  onChange={(e) => void submit([l.id], !e.target.checked)}
                />
              </label>
            );
          })}
        </div>
      </div>
      {loadFailed && !busy && (
        <button onClick={() => setRetry((n) => n + 1)}>Tentar novamente</button>
      )}
      {!busy && !loadFailed && !filtered.length && <small>Nenhuma lista encontrada.</small>}

      <small>
        Marque para adicionar. Desmarque para remover. Alterações confirmadas automaticamente.
      </small>
    </div>
  );
}
