import { debug } from './debug';
import { ownedLists, fetchMembers, addMember, relayLists } from './list-api';
import { useEffect, useState, useRef, type ReactNode } from 'react';
import {
  accountId,
  discover,
  visibleMembers,
  read,
  save,
  videoTimeline,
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
  const [query, setQuery] = useState('');
  const [listQuery, setListQuery] = useState('');
  const [loaded, setLoaded] = useState<string[]>([]);
  const lock = useRef(false);
  const [lists, setLists] = useState<List[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [verified, setVerified] = useState<List[]>([]);
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  async function refresh(id?: string) {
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
        const fetched = await fetchMembers(id, signal);
        if (account !== accountId()) throw Error('Conta alterada');
        const old = await read<Member[]>('members', [], account);
        const next = [...old.filter((m) => m.listId !== id), ...fetched];
        await save('members', next, account);
        setMembers(next);
        setLoaded((old) => [...new Set([...old, id])]);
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
    if (lock.current || !target || !chosen.length || !verified.some((l) => l.id === target)) return;
    if (!confirm('Copiar ' + chosen.length + ' membros para a lista selecionada?')) return;
    lock.current = true;
    setBusy(true);
    setError('');
    let done = 0;
    try {
      const signal = AbortSignal.timeout(60000);
      const account = accountId();
      const own = await ownedLists(signal);
      if (!own.some((l) => l.id === target)) throw Error('Destino não confirmado');
      for (const id of chosen) {
        if (account !== accountId()) throw Error('Conta alterada');
        await addMember(target, id, signal);
        done++;
      }
      await save('recent-list', target);
      setChosen([]);
    } catch (e) {
      debug('lists', 'error', 'sync/copy', String(e));
      setError(done + ' inclusões confirmadas. ' + String(e));
    } finally {
      lock.current = false;
      setBusy(false);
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
          const merged = [...new Map(
            [...cached, ...discovered].map((l) => [l.id, l])
          ).values()];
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
        const cached = await read<List[]>('lists', []);
        const next = [...new Map([...cached, ...discover()].map((l) => [l.id, l])).values()];
        const old = await read<Member[]>('members', []);
        const visible = capture
          ? visibleMembers().filter((m) => next.some((l) => l.id === m.listId))
          : [];
        const all = [
          ...new Map(
            [...visible, ...old].map((m) => [m.listId + ':' + m.handle.toLowerCase(), m]),
          ).values(),
        ];
        if (!active || accountId() !== account) return;
        if (JSON.stringify(next) !== JSON.stringify(cached)) await save('lists', next);
        if (JSON.stringify(all) !== JSON.stringify(old)) await save('members', all);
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
  const current = lists.find((l) => l.id === selected);
  const filtered = members.filter(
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
          <small>
            {members.filter((m) => m.listId === selected).length} membros locais ·{' '}
            {loaded.includes(selected) ? 'Sincronizada nesta sessão' : 'Cache local'}
          </small>
          <div className="xthree:flex xthree:flex-wrap xthree:items-center xthree:gap-2">
            <button
              className="xthree:rounded-full xthree:bg-[#1d9bf0] xthree:px-4 xthree:py-2.5 xthree:font-semibold xthree:text-white xthree:disabled:opacity-50"
              disabled={busy}
              onClick={() => void refresh(selected)}
            >
              {busy ? 'Carregando…' : 'Buscar membros'}
            </button>
            {timeline && <NativeAction href={videoTimeline(selected)}>▶ Vídeos</NativeAction>}
            <NativeAction href={'/i/lists/' + selected + '/members'}>Abrir no X</NativeAction>
          </div>
          <input
            className="xthree:w-full xthree:rounded-xl xthree:border xthree:border-current/20 xthree:bg-transparent xthree:p-3"
            placeholder="Buscar nome ou @usuário"
            aria-label="Buscar membros"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {copyEnabled && (
            <div className="xthree:flex xthree:flex-wrap xthree:items-center xthree:gap-2">
              <button onClick={() => setChosen([...new Set([...chosen, ...ids])])}>
                Selecionar visíveis
              </button>
              <button onClick={() => setChosen([])}>Limpar seleção</button>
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
              {busy
                ? 'Consultando GraphQL…'
                : 'Nenhum membro encontrado. Use Buscar membros ou abra a lista no X para captura local.'}
            </small>
          )}
          {filtered.map((m) => (
            <div
              className="xthree:flex xthree:items-center xthree:gap-3 xthree:border-b xthree:border-current/10 xthree:py-3"
              key={m.handle}
            >
              {copyEnabled && m.userId && (
                <input
                  type="checkbox"
                  aria-label={'Selecionar ' + m.handle}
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
          {copyEnabled && chosen.length > 0 && (
            <div className="xthree:flex xthree:flex-wrap xthree:items-center xthree:gap-2">
              <select
                aria-label="Lista de destino"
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
          <h3>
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
            <NativeAction href="/i/lists">Abrir listas no X</NativeAction>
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
          {lists
            .filter((l) => l.name.toLowerCase().includes(listQuery.trim().toLowerCase()))
            .map((l) => (
              <button
                className="xthree:flex xthree:w-full xthree:items-center xthree:justify-between xthree:rounded-xl xthree:border xthree:border-current/15 xthree:p-3 xthree:text-left"
                key={l.id}
                onClick={() => {
                  setSelected(l.id);
                  setQuery('');
                  setChosen([]);
                  setTarget('');
                  setError('');
                  if (capture && !loaded.includes(l.id)) void refresh(l.id);
                }}
              >
                <span>
                  <strong>{l.name || 'Lista ' + l.id}</strong>
                  <small>{members.filter((m) => m.listId === l.id).length} membros locais</small>
                </span>
                <span aria-hidden="true">›</span>
              </button>
            ))}
        </>
      )}
    </div>
  );
}
