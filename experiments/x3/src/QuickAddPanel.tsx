import { useEffect, useState, useRef } from 'react';
import { accountId, read, save, type List } from './list-cache';
import { ownedLists, resolveUser, addMember } from './list-api';
export function QuickAddPanel({ handle, onClose }: { handle: string; onClose: () => void }) {
  const [lists, setLists] = useState<List[]>([]),
    [selected, setSelected] = useState<string[]>([]),
    [status, setStatus] = useState('Carregando listas…'),
    [busy, setBusy] = useState(true);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    const c = new AbortController();
    controller.current = c;
    const account = accountId();
    void (async () => {
      try {
        const own = await ownedLists(AbortSignal.any([c.signal, AbortSignal.timeout(60000)]));
        const recent = await read('recent-list', '');
        if (c.signal.aborted || account !== accountId()) return;
        setLists(own);
        setSelected(own.some((l) => l.id === recent) ? [recent] : []);
        setStatus(own.length ? '' : 'Nenhuma lista própria confirmada');
      } catch (e) {
        if (!c.signal.aborted) setStatus(String(e));
      } finally {
        if (!c.signal.aborted) setBusy(false);
      }
    })();
    return () => c.abort();
  }, [handle]);
  async function submit() {
    if (busy || !selected.length) return;
    setBusy(true);
    let done = 0;
    const account = accountId();
    try {
      const signal = AbortSignal.any([controller.current!.signal, AbortSignal.timeout(60000)]);
      const own = await ownedLists(signal);
      if (selected.some((id) => !own.some((l) => l.id === id)))
        throw Error('Destino não confirmado');
      const user = await resolveUser(handle, signal);
      for (const id of selected) {
        if (account !== accountId()) throw Error('Conta alterada');
        await addMember(id, user, signal);
        done++;
        await save('recent-list', id);
      }
      setStatus(done + ' inclusões confirmadas');
      setSelected([]);
    } catch (e) {
      setStatus(done + ' inclusões confirmadas. ' + String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="xthree:flex xthree:flex-col xthree:gap-3">
      <div className="xthree:flex xthree:items-center xthree:justify-between">
        <strong>Adicionar @{handle}</strong>
        <button onClick={onClose}>Voltar</button>
      </div>
      <small role="status">{status}</small>
      {lists.map((l) => (
        <label key={l.id}>
          <span>{l.name}</span>
          <input
            type="checkbox"
            disabled={busy}
            checked={selected.includes(l.id)}
            onChange={(e) =>
              setSelected((old) =>
                e.target.checked ? [...old, l.id] : old.filter((id) => id !== l.id),
              )
            }
          />
        </label>
      ))}
      <button
        className="xthree:rounded-full xthree:bg-[#1d9bf0] xthree:px-4 xthree:py-3 xthree:font-bold xthree:text-white"
        disabled={busy || !selected.length}
        onClick={() => void submit()}
      >
        Adicionar a {selected.length} listas
      </button>
    </div>
  );
}
