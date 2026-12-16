import * as Tabs from '@radix-ui/react-tabs';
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
    <div className="x3-debug">
      <Tabs.Root
        value={network ? 'network' : 'dom'}
        onValueChange={(v) => setNetwork(v === 'network')}
      >
        <Tabs.List className="x3-tabs" aria-label="Diagnóstico">
          <Tabs.Trigger value="dom">Eventos</Tabs.Trigger>
          <Tabs.Trigger value="network">Rede</Tabs.Trigger>
        </Tabs.List>
      </Tabs.Root>
      {network ? (
        <NetworkPanel />
      ) : (
        <>
          <div className="xthree:flex xthree:gap-2">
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
            <div key={i} className="x3-event" data-status={e.status}>
              <strong>
                {e.status} · {e.feature} ×{e.count}
              </strong>
              <small>{new Date(e.time).toLocaleTimeString()}</small>
              <div className="xthree:break-all xthree:font-mono xthree:text-xs">{e.query}</div>
              <small className="xthree:break-all">{e.detail}</small>
              <button
                onClick={() => void navigator.clipboard.writeText(JSON.stringify(e, null, 2))}
              >
                Copiar evento
              </button>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
