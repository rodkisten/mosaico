import { catalog } from "./graphql-registry";
import { useEffect, useState } from "react";
import { networkReport, clearNetwork, pauseNetwork } from "./network";

export function NetworkPanel() {
  const [report, setReport] = useState(networkReport);
  const [filter, setFilter] = useState("");
  const [notice, setNotice] = useState("");
  const [onlyFailures, setOnlyFailures] = useState(false);
  const [limit, setLimit] = useState(50);

  useEffect(() => {
    const t = setInterval(() => setReport(networkReport()), 750);
    return () => clearInterval(t);
  }, []);

  const operations = catalog().filter((op) =>
    JSON.stringify(op).toLowerCase().includes(filter.toLowerCase()),
  );
  const isFailure = (e: (typeof report.entries)[number]) =>
    Boolean(e.error) || (e.status ?? 0) >= 400;
  const rows = report.entries.filter(
    (e) =>
      (!onlyFailures || isFailure(e)) &&
      JSON.stringify(e).toLowerCase().includes(filter.toLowerCase()),
  );

  async function copy(value: unknown) {
    try {
      await navigator.clipboard.writeText(JSON.stringify(value, null, 2));
      setNotice("Copiado");
    } catch {
      setNotice("Falha ao copiar");
    }
  }

  return (
    <div className="x3-debug">
      <div className="x3-event">
        <strong>
          {report.entries.length} requisições ·{" "}
          {report.entries.filter(isFailure).length} falhas
        </strong>
        <small>
          Fetch: {report.hookFetch} · XHR: {report.hookXHR} · Workers:{" "}
          {report.hookWorker ?? 0} · SW bypass: {report.bypassedSW ?? 0} ·
          Resources: {report.observedResources}
        </small>
        <small>Performance: {report.resourceObserver}</small>
      </div>

      {!report.entries.length && (
        <div className="x3-warning">
          Nenhuma requisição capturada. Navegue no X e abra uma lista. Se
          Resources aumentar mas Fetch/XHR/Workers permanecerem zerados,
          verifique se o userscript está rodando em{" "}
          <code>@run-at document-start</code> ou se a CSP bloqueou a injeção na
          página.
        </div>
      )}

      <small>
        {report.mode} · {report.storageStatus} · {report.entries.length}{" "}
        requisições · {report.dropped} descartadas
      </small>

      <div className="x3-diagnostic-toolbar">
        <button
          aria-pressed={onlyFailures}
          onClick={() => {
            setOnlyFailures(!onlyFailures);
            setLimit(50);
          }}
        >
          Somente falhas
        </button>
        <button
          onClick={() => {
            pauseNetwork(!report.paused);
            setReport(networkReport());
          }}
        >
          {report.paused ? "Retomar" : "Pausar"}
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
                    e.operation + ":" + e.queryId,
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
        <button
          onClick={() =>
            void copy([
              ...new Map(
                report.entries
                  .filter((e) => !e.queryId)
                  .map((e) => [
                    e.method + ":" + e.endpoint,
                    {
                      method: e.method,
                      operation: e.operation,
                      endpoint: e.endpoint,
                      parameterKeys: e.parameterKeys,
                      variables: e.variables,
                      responseShape: e.responseShape,
                    },
                  ]),
              ).values(),
            ])
          }
        >
          Copiar catálogo REST
        </button>
      </div>

      <input
        aria-label="Filtrar requisições"
        placeholder="Filtrar operação, endpoint, status ou ID"
        value={filter}
        onChange={(e) => {
          setFilter(e.target.value);
          setLimit(50);
        }}
      />
      <small role="status">{notice}</small>
      <details>
        <summary>GraphQL Registry · {operations.length} operações</summary>
        <button onClick={() => void copy(catalog())}>
          Exportar registry JSON
        </button>
        {operations.map((op) => (
          <div className="x3-event" key={op.operation + op.queryId + op.method}>
            <strong>{op.operation}</strong>
            <small>
              {op.method} · {op.verified ? "Verificada" : "Descoberta"} ·{" "}
              {op.source}
            </small>
            <small>{op.queryId}</small>
            <button onClick={() => void copy(op)}>Copiar operação</button>
          </div>
        ))}
      </details>

      {rows
        .slice()
        .reverse()
        .slice(0, limit)
        .map((e) => (
          <div
            key={e.id}
            className="x3-event"
            data-status={isFailure(e) ? "error" : undefined}
          >
            <strong>
              {e.method} · {e.operation}
            </strong>
            <small>
              {e.status ?? "pendente"} · {e.ms ?? 0} ms · {e.transport}
            </small>
            <small className="xthree:break-all">
              {e.queryId || e.endpoint}
            </small>
            <small>
              {Object.keys(e.variables ?? {}).join(", ") ||
                (e.parameterKeys ?? []).join(", ")}
            </small>
            <details>
              <summary>Schema e detalhes</summary>
              <pre className="xthree:whitespace-pre-wrap xthree:break-all">
                {JSON.stringify(e, null, 2)}
              </pre>
            </details>
            <button onClick={() => void copy(e)}>Copiar requisição</button>
          </div>
        ))}
      {!rows.length && <small>Nenhuma requisição neste filtro.</small>}
      {rows.length > limit && (
        <button onClick={() => setLimit((n) => n + 50)}>
          Mostrar mais requisições
        </button>
      )}
    </div>
  );
}
