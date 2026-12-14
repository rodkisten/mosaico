import { debug } from './debug';
import { ownedLists, fetchMembers, addMember } from './list-api';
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
      const own = await ownedLists(signal);
      if (account !== accountId()) throw Error('Conta alterada');
      setVerified(own);
      await save('lists', own);
      setLists(own);
      if (id && own.some((l) => l.id === id)) {
        const fetched = await fetchMembers(id, signal);
        if (account !== accountId()) throw Error('Conta alterada');
        const old = await read<Member[]>('members', []);
        const next = [...old.filter((m) => m.listId !== id), ...fetched];
        await save('members', next);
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

        const signal = AbortSignal.any([c.signal, AbortSignal.timeout(60000)]);
        const own = await ownedLists(signal);
        signal.throwIfAborted();
        await save('lists', own, account);
        if (active) {
          setLists(own);
          setVerified(own);
        }
        if (id && own.some((l) => l.id === id)) {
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
  return (
    <div className="xthree:flex xthree:flex-col xthree:gap-3">
      <h3>Suas listas · {lists.length}</h3>
      <input
        aria-label="Buscar listas"
        placeholder="Buscar listas"
        value={listQuery}
        onChange={(e) => setListQuery(e.target.value)}
        className="xthree:rounded-full xthree:border xthree:px-4 xthree:py-2 xthree:bg-transparent xthree:text-inherit"
      />
      <small>
        {verified.length} listas confirmadas pela API · {members.length} registros de membros locais
      </small>
      <input
        className="xthree:rounded-full xthree:border xthree:border-solid xthree:border-[#71767b55] xthree:px-4 xthree:py-2 xthree:bg-transparent xthree:text-inherit"
        aria-label="Buscar membros"
        placeholder="Buscar membros"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {capture && (
        <button disabled={busy} onClick={() => void refresh()}>
          Sincronizar listas
        </button>
      )}
      {error && <small role="alert">{error}</small>}
      {!lists.length && (
        <small>
          Abra Suas listas no X para detectar as listas. A propriedade ainda precisa ser confirmada
          pela API.
        </small>
      )}
      {lists
        .filter((l) => l.name.toLowerCase().includes(listQuery.trim().toLowerCase()))
        .map((l) => (
          <div
            className="xthree:flex xthree:flex-wrap xthree:items-center xthree:gap-2 xthree:border-t xthree:border-solid xthree:border-[#71767b55] xthree:py-3"
            key={l.id}
          >
            <button
              onClick={() => {
                setSelected(selected === l.id ? '' : l.id);
                setChosen([]);
                setTarget('');
                if (selected !== l.id && capture && !loaded.includes(l.id)) void refresh(l.id);
              }}
              aria-expanded={selected === l.id}
            >
              {l.name} · {members.filter((m) => m.listId === l.id).length} membros locais
            </button>
            <NativeAction href={'/i/lists/' + l.id + '/members'}>Membros</NativeAction>
            {capture && (
              <button disabled={busy} onClick={() => void refresh(l.id)}>
                Sincronizar membros
              </button>
            )}
            {timeline && (
              <NativeAction href={videoTimeline(l.id)}>Ver timeline da lista</NativeAction>
            )}
            {selected === l.id && busy && <small role="status">Sincronizando membros…</small>}
            {selected === l.id && !busy && !members.some((m) => m.listId === l.id) && (
              <small>
                {loaded.includes(l.id)
                  ? 'Nenhum membro retornado.'
                  : 'Nenhum membro local. Sincronize para carregar.'}
              </small>
            )}
            {selected === l.id &&
              members
                .filter(
                  (m) =>
                    m.listId === l.id &&
                    (!query ||
                      ('@' + m.handle + ' ' + m.name).toLowerCase().includes(query.toLowerCase())),
                )
                .map((m) => (
                  <div
                    className="xthree:flex xthree:w-full xthree:items-center xthree:gap-2"
                    key={m.handle}
                  >
                    {m.avatar && m.avatar.startsWith('https://pbs.twimg.com/') && (
                      <img
                        className="xthree:size-8 xthree:rounded-full"
                        src={m.avatar}
                        alt=""
                        loading="lazy"
                      />
                    )}
                    {copyEnabled && m.userId && (
                      <input
                        aria-label={'Selecionar ' + m.handle}
                        type="checkbox"
                        checked={chosen.includes(m.userId)}
                        onChange={(e) => {
                          const id = m.userId!;
                          setChosen((old) =>
                            e.target.checked ? [...old, id] : old.filter((x) => x !== id),
                          );
                        }}
                      />
                    )}
                    <NativeAction href={'/' + m.handle}>
                      <strong>{m.name !== m.handle ? m.name : '@' + m.handle}</strong>
                      {m.name !== m.handle && <small>@{m.handle}</small>}
                    </NativeAction>
                  </div>
                ))}
          </div>
        ))}
      {copyEnabled && selected && (
        <div>
          <select
            aria-label="Lista de destino"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          >
            <option value="">Lista de destino</option>
            {verified
              .filter((l) => l.id !== selected)
              .map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
          </select>
          <button disabled={busy || !target || !chosen.length} onClick={() => void copy()}>
            Copiar {chosen.length} membros
          </button>
        </div>
      )}
    </div>
  );
}
