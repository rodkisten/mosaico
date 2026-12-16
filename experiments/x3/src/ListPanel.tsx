import { mergeMembers } from './member-merge';
import { ListCard, ListSkeleton } from './ListCard';
import { TimelinePanel } from './TimelinePanel';
import { debug } from './debug';
import { ownedLists, fetchMembers, addMember, relayLists, fetchRelayUsers } from './list-api';
import { useEffect, useState, useRef, type ReactNode } from 'react';
import {
  accountId,
  discover,
  visibleMembers,
  read,
  save,
  type List,
  type Member,
} from './list-cache';
export function FeatureToggle({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label>
      <span>
        {title}
        <small>{description}</small>
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}
export function NativeAction({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="native-action" href={href}>
      {children}
    </a>
  );
}
export function ListPanel({
  capture,
  timeline,
  copyEnabled,
  autoSync,
}: {
  capture: boolean;
  timeline: boolean;
  copyEnabled: boolean;
  autoSync: boolean;
}) {
  const [kind, setKind] = useState<'members' | 'subscribers'>('members');
  const [subscribers, setSubscribers] = useState<Member[]>([]);
  const [query, setQuery] = useState('');
  const [listQuery, setListQuery] = useState('');
  const [loaded, setLoaded] = useState<string[]>([]);
  const lock = useRef(false);
  const cancelCopy = useRef(false);
  const [copying, setCopying] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');
  const [copyProgress, setCopyProgress] = useState({
    total: 0,
    done: 0,
    skipped: 0,
  });
  const [lists, setLists] = useState<List[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [verified, setVerified] = useState<List[]>([]);
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  async function refresh(id?: string, mode: 'members' | 'subscribers' = kind) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const signal = AbortSignal.timeout(60000);
      const account = accountId();
      const discovered = id ? null : await relayLists(signal);
      if (account !== accountId()) throw Error('Conta alterada');
      if (discovered) {
        const own = discovered.filter((l) => l.ownership === 'owned');
        setVerified(own);
        const merged = [...new Map([...lists, ...discovered].map((l) => [l.id, l])).values()];
        await save('lists', merged, account);
        setLists(merged);
      }
      if (id) {
        const fetched = await fetchRelayUsers(id, mode, signal);
        if (account !== accountId()) throw Error('Conta alterada');
        const old = await read<Member[]>(mode, [], account);
        const next = [...old.filter((m) => m.listId !== id), ...fetched];
        await save(mode, next, account);
        if (account !== accountId()) throw Error('Conta alterada');
        if (mode === 'members') setMembers(next);
        else setSubscribers(next);
        setLoaded((old) => [...new Set([...old, mode + ':' + id])]);
      }
    } catch (e) {
      debug('lists', 'error', 'sync/copy', String(e));
      setError(String(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function copy() {
    if (
      lock.current ||
      !target ||
      !chosen.length ||
      target === selected ||
      !verified.some((l) => l.id === target)
    )
      return;

    const account = accountId();
    if (!account) return;

    const destination = target;
    const source = kind === 'members' ? members : subscribers;
    const allowed = new Set(source.filter((m) => m.listId === selected).map((m) => m.userId));

    const queue = [...new Set(chosen)].filter((id) => allowed.has(id) && /^[0-9]+$/.test(id));

    if (!queue.length) return;

    const destinationName = verified.find((l) => l.id === destination)?.name;

    if (!confirm('Copiar ' + queue.length + ' usuários para ' + destinationName + '?')) return;

    lock.current = true;
    cancelCopy.current = false;
    setBusy(true);
    setCopying(true);
    setError('');
    setCopyStatus('Confirmando destino…');
    setCopyProgress({ total: queue.length, done: 0, skipped: 0 });

    let done = 0;
    let skipped = 0;
    let attempted: string | undefined;

    try {
      const signal = AbortSignal.timeout(120000);
      const own = await ownedLists(signal);

      if (!own.some((l) => l.id === destination)) throw Error('Destino não confirmado');

      if (account !== accountId()) throw Error('Conta alterada');

      setCopyStatus('Verificando membros existentes…');

      const existing = await fetchMembers(destination, signal);
      const present = new Set(existing.map((m) => m.userId));

      for (const id of queue) {
        if (cancelCopy.current) break;

        signal.throwIfAborted();
        if (account !== accountId()) throw Error('Conta alterada');

        if (present.has(id)) {
          skipped++;
        } else {
          setCopyStatus('Copiando ' + (done + skipped + 1) + '/' + queue.length);
          attempted = id;

          await addMember(destination, id, signal);

          attempted = undefined;
          present.add(id);
          done++;
        }

        setChosen((old) => old.filter((value) => value !== id));
        setCopyProgress({ total: queue.length, done, skipped });
      }

      if (account !== accountId()) throw Error('Conta alterada');

      if (done) await save('recent-list', destination, account);

      setCopyStatus(
        (cancelCopy.current ? 'Cancelada. ' : 'Concluída. ') +
          done +
          ' inclusões confirmadas · ' +
          skipped +
          ' já presentes',
      );
    } catch (error) {
      debug('lists', 'error', 'copy', String(error));

      setError(
        done +
          ' inclusões confirmadas · ' +
          skipped +
          ' já presentes. ' +
          String(error) +
          (attempted ? ' Verifique o destino antes de repetir a última inclusão.' : ''),
      );

      setCopyStatus('Operação interrompida');
    } finally {
      // Invalidate destination freshness after any attempted mutation.
      if (done || attempted) {
        setLoaded((old) => old.filter((key) => key !== 'members:' + destination));
      }

      lock.current = false;
      setBusy(false);
      setCopying(false);
    }
  }
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!capture || !autoSync) return;
    let active = true;
    const c = new AbortController();
    const account = accountId();
    async function run() {
      if (!active || lock.current || document.hidden || !account || account !== accountId()) return;
      const route = location.pathname;
      const id = route.match(/\/lists\/(\d+)(?:\/members)?\/?$/)?.[1];
      if (!id && !/\/lists\/?$/.test(route)) return;
      lock.current = true;
      try {
        const key = 'sync:' + (id ?? 'lists');
        const last = await read(key, 0, account);
        if (Date.now() - last < 300000) return;
        await save(key, Date.now(), account);

        const signal = AbortSignal.any([c.signal, AbortSignal.timeout(60000)]);
        if (!id) {
          const discovered = await relayLists(signal);
          const cached = await read<List[]>('lists', [], account);
          const merged = [...new Map([...cached, ...discovered].map((l) => [l.id, l])).values()];
          signal.throwIfAborted();
          if (account !== accountId()) throw Error('Conta alterada');
          await save('lists', merged, account);
          if (active) {
            setLists(merged);
            setVerified(discovered.filter((l) => l.ownership === 'owned'));
          }
        }
        if (id) {
          const fetched = await fetchMembers(id, signal);
          const old = await read<Member[]>('members', [], account);
          signal.throwIfAborted();
          const next = [...old.filter((m) => m.listId !== id), ...fetched];
          await save('members', next, account);
          if (active) setMembers(next);
        }
        await save(key, Date.now(), account);
      } catch (e) {
        debug('lists', 'error', 'sync/copy', String(e));
        if (active) setError(String(e));
      } finally {
        lock.current = false;
      }
    }
    void run();
    const timer = setInterval(() => void run(), 15000);
    return () => {
      active = false;
      c.abort();
      clearInterval(timer);
    };
  }, [capture, autoSync]);
  useEffect(() => {
    let active = true;
    let busy = false;
    const account = accountId();
    async function sync() {
      if (lock.current || busy || !active || !account || accountId() !== account) return;
      busy = true;
      try {
        const cached = await read<List[]>('lists', [], account);
        const next = [...new Map([...cached, ...discover()].map((l) => [l.id, l])).values()];
        const old = await read<Member[]>('members', [], account);
        const visible = capture
          ? visibleMembers().filter((m) => next.some((l) => l.id === m.listId))
          : [];
        const all = mergeMembers(old, visible);
        if (!active || accountId() !== account) return;
        if (JSON.stringify(next) !== JSON.stringify(cached)) await save('lists', next, account);
        if (JSON.stringify(all) !== JSON.stringify(old)) await save('members', all, account);
        if (active) {
          setLists(next);
          setMembers(all);
        }
      } catch (e) {
        debug('lists', 'error', 'sync/copy', String(e));
        if (active) setError(String(e));
      } finally {
        busy = false;
      }
    }
    void sync();
    const timer = setInterval(() => void sync(), 1500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [capture]);
  useEffect(() => {
    let active = true;
    const account = accountId();
    if (account) {
      void read<Member[]>('subscribers', [], account)
        .then((data) => {
          if (active && account === accountId()) setSubscribers(data);
        })
        .catch((error) => {
          if (active) setError(String(error));
        });
    }
    return () => {
      active = false;
    };
  }, []);

  const people = kind === 'members' ? members : subscribers;
  const current = lists.find((l) => l.id === selected);
  const filtered = people.filter(
    (m) =>
      m.listId === selected &&
      (m.name + ' @' + m.handle).toLowerCase().includes(query.toLowerCase()),
  );
  const ids = filtered.flatMap((m) => (m.userId ? [m.userId] : []));
  return (
    <div className="xthree:flex xthree:flex-col xthree:gap-3 xthree:py-3">
      {current ? (
        <>
          <button
            className="xthree:self-start xthree:rounded-full xthree:px-3 xthree:py-2"
            disabled={busy}
            onClick={() => {
              setSelected('');
              setChosen([]);
              setTarget('');
              setError('');
            }}
          >
            ← Todas as listas
          </button>
          <h3>{current.name || 'Lista ' + current.id}</h3>
          <div
            role="group"
            aria-label="Tipo de usuários"
            className="xthree:flex xthree:gap-1 xthree:rounded-full xthree:bg-current/5 xthree:p-1"
          >
            {(['members', 'subscribers'] as const).map((mode) => (
              <button
                key={mode}
                disabled={busy}
                aria-pressed={kind === mode}
                className="xthree:flex-1 xthree:rounded-full xthree:px-3 xthree:py-2 xthree:aria-pressed:bg-[#1d9bf0] xthree:aria-pressed:text-white"
                onClick={() => {
                  setKind(mode);
                  setQuery('');
                  setChosen([]);
                  setTarget('');
                  setError('');
                }}
              >
                {mode === 'members' ? 'Membros' : 'Inscritos'}
              </button>
            ))}
          </div>
          <small>
            {people.filter((m) => m.listId === selected).length}{' '}
            {kind === 'members' ? 'membros' : 'inscritos'} ·{' '}
            {loaded.includes(kind + ':' + selected) ? 'Sincronizada nesta sessão' : 'Cache local'}
          </small>
          <div className="xthree:flex xthree:flex-wrap xthree:items-center xthree:gap-2">
            <button
              className="xthree:rounded-full xthree:bg-[#1d9bf0] xthree:px-4 xthree:py-2.5 xthree:font-semibold xthree:text-white xthree:disabled:opacity-50"
              disabled={busy}
              onClick={() => void refresh(selected)}
            >
              {busy ? 'Carregando…' : kind === 'members' ? 'Buscar membros' : 'Buscar inscritos'}
            </button>

            <NativeAction href={'/i/lists/' + selected + '/' + kind}>Abrir no X</NativeAction>
          </div>
          {timeline && <TimelinePanel key={selected} id={selected} />}
          <input
            className="xthree:w-full xthree:rounded-xl xthree:border xthree:border-current/20 xthree:bg-transparent xthree:p-3"
            placeholder="Buscar nome ou @usuário"
            aria-label={kind === 'members' ? 'Buscar membros' : 'Buscar inscritos'}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {copyEnabled && (
            <div className="xthree:flex xthree:flex-wrap xthree:items-center xthree:gap-2">
              <button disabled={busy} onClick={() => setChosen([...new Set([...chosen, ...ids])])}>
                Selecionar visíveis
              </button>
              <button disabled={busy} onClick={() => setChosen([])}>
                Limpar seleção
              </button>
              <small>{chosen.length} selecionados</small>
            </div>
          )}
          {error && (
            <div role="alert" className="x3-warning">
              {error}
            </div>
          )}
          {!filtered.length && (
            <small>
              {busy ? 'Consultando GraphQL…' : 'Nenhum resultado. Sincronize ou abra a lista no X.'}
            </small>
          )}
          {filtered.map((m) => (
            <div
              className="xthree:flex xthree:items-center xthree:gap-3 xthree:rounded-xl xthree:border xthree:border-current/10 xthree:p-3 xthree:transition-colors xthree:hover:bg-current/5"
              key={m.handle}
            >
              {copyEnabled && m.userId && (
                <input
                  type="checkbox"
                  aria-label={'Selecionar ' + m.handle}
                  disabled={busy}
                  checked={chosen.includes(m.userId)}
                  onChange={(e) => {
                    const id = m.userId!;
                    setChosen((old) =>
                      e.target.checked ? [...new Set([...old, id])] : old.filter((x) => x !== id),
                    );
                  }}
                />
              )}
              {m.avatar?.startsWith('https://pbs.twimg.com/') && (
                <img
                  className="xthree:size-10 xthree:rounded-full"
                  src={m.avatar}
                  alt=""
                  loading="lazy"
                />
              )}
              <a href={'/' + m.handle}>
                <strong>{m.name}</strong>
                <small>@{m.handle}</small>
              </a>
            </div>
          ))}
          {copyProgress.total > 0 && (
            <div className="xthree:rounded-2xl xthree:border xthree:border-current/15 xthree:p-4">
              <div className="xthree:flex xthree:items-center xthree:justify-between">
                <strong>Copiar usuários</strong>
                <small>
                  {copyProgress.done + copyProgress.skipped}/{copyProgress.total}
                </small>
              </div>
              <progress
                className="xthree:my-3 xthree:w-full xthree:accent-[#1d9bf0]"
                max={copyProgress.total}
                value={copyProgress.done + copyProgress.skipped}
                aria-label="Progresso da cópia"
              />
              <small role="status" aria-live="polite">
                {copyStatus}
              </small>
              <small>
                {copyProgress.done} adicionados · {copyProgress.skipped} já presentes
              </small>
              {copying && (
                <button
                  className="xthree:mt-3 xthree:rounded-full xthree:border xthree:border-current/20 xthree:px-4 xthree:py-2"
                  onClick={() => {
                    cancelCopy.current = true;
                    setCopyStatus('Cancelando após a operação atual…');
                  }}
                >
                  Cancelar
                </button>
              )}
            </div>
          )}
          {copyEnabled && chosen.length > 0 && (
            <div className="xthree:flex xthree:flex-wrap xthree:items-center xthree:gap-2">
              <select
                aria-label="Lista de destino"
                disabled={busy}
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              >
                <option value="">Escolher destino</option>
                {verified
                  .filter((l) => l.id !== selected)
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
              </select>
              <button
                className="xthree:rounded-full xthree:bg-[#1d9bf0] xthree:px-4 xthree:py-2.5 xthree:font-semibold xthree:text-white xthree:disabled:opacity-50"
                disabled={busy || !target}
                onClick={() => void copy()}
              >
                Copiar {chosen.length}
              </button>
              {!verified.length && (
                <button disabled={busy} onClick={() => void refresh()}>
                  Confirmar listas de destino
                </button>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          <h3 className="xthree:text-xl xthree:font-bold xthree:tracking-tight">
            Minhas listas{' '}
            <small>
              {lists.length} listas · {verified.length} confirmadas
            </small>
          </h3>
          <div className="xthree:flex xthree:flex-wrap xthree:items-center xthree:gap-2">
            <button
              className="xthree:rounded-full xthree:bg-[#1d9bf0] xthree:px-4 xthree:py-2.5 xthree:font-semibold xthree:text-white xthree:disabled:opacity-50"
              disabled={busy}
              onClick={() => void refresh()}
            >
              {busy ? 'Sincronizando…' : 'Sincronizar listas'}
            </button>
            <NativeAction
              href={(() => {
                const profile = document.querySelector<HTMLAnchorElement>(
                  'a[data-testid="AppTabBar_Profile_Link"]',
                );
                const handle = profile?.pathname.split('/').filter(Boolean);
                return handle?.length === 1 && /^[A-Za-z0-9_]{1,15}$/.test(handle[0])
                  ? '/' + handle[0] + '/lists'
                  : '/i/lists';
              })()}
            >
              Abrir listas no X
            </NativeAction>
          </div>
          <input
            className="xthree:w-full xthree:rounded-xl xthree:border xthree:border-current/20 xthree:bg-transparent xthree:p-3"
            aria-label="Buscar listas"
            placeholder="Buscar lista…"
            value={listQuery}
            onChange={(e) => setListQuery(e.target.value)}
          />
          {error && (
            <div role="alert" className="x3-warning">
              {error}
            </div>
          )}
          {busy && !lists.length && (
            <div
              role="status"
              aria-label="Carregando listas"
              className="xthree:flex xthree:flex-col xthree:gap-2"
            >
              {[0, 1, 2].map((i) => (
                <ListSkeleton key={i} />
              ))}
            </div>
          )}
          {lists
            .filter((l) => l.name.toLowerCase().includes(listQuery.trim().toLowerCase()))
            .map((l) => (
              <ListCard
                key={l.id}
                list={l}
                members={members.filter((m) => m.listId === l.id)}
                verified={verified.some((v) => v.id === l.id)}
                synced={loaded.includes('members:' + l.id)}
                disabled={busy}
                onOpen={() => {
                  setSelected(l.id);
                  setKind('members');
                  setQuery('');
                  setChosen([]);
                  setTarget('');
                  setError('');
                  setCopyStatus('');
                  setCopyProgress({ total: 0, done: 0, skipped: 0 });
                  if (capture && !loaded.includes('members:' + l.id)) void refresh(l.id, 'members');
                }}
              />
            ))}
        </>
      )}
    </div>
  );
}
