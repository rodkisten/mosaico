import { NetworkPanel } from './NetworkPanel';
import { useEffect, useState } from 'react';
import { snapshot, clearDebug } from './debug';
export function DebugPanel({ onInspect }: { onInspect: () => void }) {
  const [network, setNetwork] = useState(false);
  const [rows, setRows] = useState(snapshot);
  const [filter, setFilter] = useState('');
  useEffect(() => {
    const timer = setInterval(() => setRows(snapshot()), 1000);
    return () => clearInterval(timer);
  }, []);
  const visible = rows.filter(
    (e) => !filter || JSON.stringify(e).toLowerCase().includes(filter.toLowerCase()),
  );
  return (
    <div className="flex flex-col gap-3 py-3">
      <button onClick={() => setNetwork(!network)}>{network ? 'DOM / erros' : 'Network'}</button>
      {network ? (
        <NetworkPanel />
      ) : (
        <>
          <div className="flex gap-2">
            <button onClick={onInspect}>Inspecionar elemento</button>
            <button
              onClick={() => {
                clearDebug();
                setRows([]);
              }}
            >
              Limpar
            </button>
            <button
              onClick={() =>
                void navigator.clipboard.writeText(JSON.stringify(snapshot(), null, 2))
              }
            >
              Copiar relatório
            </button>
          </div>
          <input
            placeholder="Filtrar feature, query ou erro"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <small>{visible.length} eventos · sessão atual</small>
          {visible.map((e, i) => (
            <div key={i} className="border-t border-solid border-[#71767b55] py-2">
              <strong>
                {e.status} · {e.feature} ×{e.count}
              </strong>
              <small>{e.time}</small>
              <div className="break-all font-mono text-xs">{e.query}</div>
              <small className="break-all">{e.detail}</small>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
