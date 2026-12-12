import { useEffect, useState } from 'react';
import { networkReport, clearNetwork, pauseNetwork } from './network';
export function NetworkPanel() {
  const [report, setReport] = useState(networkReport);
  const [filter, setFilter] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const t = setInterval(() => setReport(networkReport()), 750);
    return () => clearInterval(t);
  }, []);
  const rows = report.entries.filter((e) =>
    JSON.stringify(e).toLowerCase().includes(filter.toLowerCase()),
  );
  async function copy(value: unknown) {
    try {
      await navigator.clipboard.writeText(JSON.stringify(value, null, 2));
      setNotice('Copiado');
    } catch {
      setNotice('Falha ao copiar');
    }
  }
  return (
    <div className="x3-debug">
      <div className="x3-event">
        <strong>{report.entries.length} requisições</strong>
        <small>
          Fetch: {report.hookFetch} · XHR: {report.hookXHR} · Resources: {report.observedResources}
        </small>
        <small>Performance: {report.resourceObserver}</small>
      </div>
      {!report.entries.length && (
        <div className="x3-warning">
          Nenhuma requisição capturada. Navegue no X e abra uma lista. Se Resources aumentar mas
          Fetch/XHR permanecerem zerados, o hook está isolado do contexto da página.
        </div>
      )}
      <small>
        {report.mode} · {report.storageStatus} · {report.entries.length} requisições ·{' '}
        {report.dropped} descartadas
      </small>
      <div className="flex flex-wrap gap-3">
        <button
          onClick={() => {
            pauseNetwork(!report.paused);
            setReport(networkReport());
          }}
        >
          {report.paused ? 'Retomar' : 'Pausar'}
        </button>
        <button
          onClick={() => {
            clearNetwork();
            setReport(networkReport());
          }}
        >
          Limpar
        </button>
        <button onClick={() => void copy(networkReport())}>Copiar tudo</button>
        <button onClick={() => void copy(rows)}>Copiar filtro</button>
        <button
          onClick={() =>
            void copy([
              ...new Map(
                report.entries
                  .filter((e) => e.queryId)
                  .map((e) => [
                    e.operation + ':' + e.queryId,
                    {
                      operation: e.operation,
                      queryId: e.queryId,
                      endpoint: e.endpoint,
                      variables: e.variables,
                      features: e.features,
                      responseShape: e.responseShape,
                    },
                  ]),
              ).values(),
            ])
          }
        >
          Copiar catálogo GraphQL
        </button>
      </div>
      <input
        placeholder="Filtrar operação, status ou ID"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      <small role="status">{notice}</small>
      {rows
        .slice()
        .reverse()
        .map((e) => (
          <div key={e.id} className="x3-event">
            <strong>
              {e.method} · {e.operation}
            </strong>
            <small>
              {e.status ?? 'pendente'} · {e.ms ?? 0} ms · {e.transport}
            </small>
            <small className="break-all">{e.queryId}</small>
            <small>{Object.keys(e.variables ?? {}).join(', ')}</small>
            <details>
              <summary>Schema e detalhes</summary>
              <pre className="whitespace-pre-wrap break-all">{JSON.stringify(e, null, 2)}</pre>
            </details>
            <button onClick={() => void copy(e)}>Copiar requisição</button>
          </div>
        ))}
    </div>
  );
}
