import { NetworkPanel } from "./NetworkPanel";
import { useEffect, useState } from "react";
import { snapshot, clearDebug } from "./debug";
import {
  areaLabels,
  buildDiagnostics,
  diagnosticMatches,
  type Area,
  type Diagnostic,
  type Severity,
} from "./diagnostics";

type Target = NonNullable<Diagnostic["target"]>;
type Mode = "error" | "warning" | "all";
const severityLabels: Record<Severity, string> = {
  error: "Falha",
  warning: "Atenção",
  success: "OK",
  activity: "Atividade",
};
const actionLabels: Record<Target, string> = {
  lists: "Abrir listas",
  relay: "Abrir Relay",
  mosaico: "Abrir Mosaico",
};

function DiagnosticCard({
  item,
  onNavigate,
  copy,
}: {
  item: Diagnostic;
  onNavigate: (target: Target) => void;
  copy: (value: unknown) => void;
}) {
  return (
    <article className="x3-diagnostic-card" data-severity={item.severity}>
      <div className="x3-diagnostic-meta">
        <span>{areaLabels[item.area]}</span>
        <span className="x3-diagnostic-badge">
          {severityLabels[item.severity]}
          {item.count > 1 ? " ×" + item.count : ""}
        </span>
        <time dateTime={item.time}>
          {new Date(item.time).toLocaleTimeString()}
        </time>
      </div>
      <strong className="x3-diagnostic-title">{item.title}</strong>
      <p>{item.summary}</p>
      {item.advice && <p className="x3-diagnostic-advice">{item.advice}</p>}
      {item.advice && item.target && (
        <button
          className="x3-diagnostic-link"
          onClick={() => onNavigate(item.target!)}
        >
          {actionLabels[item.target]}
        </button>
      )}
      <details className="x3-diagnostic-details">
        <summary>
          Detalhes técnicos · {item.events.length}{" "}
          {item.events.length === 1 ? "registro" : "registros"}
        </summary>
        <ol>
          {[...item.events].reverse().map((e, index) => (
            <li key={index}>
              <strong>{e.status}</strong>
              <small>
                {new Date(e.time).toLocaleTimeString()} · {e.feature}
              </small>
              <p>{e.query}</p>
              {e.detail && <p>{e.detail}</p>}
            </li>
          ))}
        </ol>
        <button onClick={() => copy(item)}>Copiar diagnóstico</button>
      </details>
    </article>
  );
}

export function DebugPanel({
  onInspect,
  onNavigate,
}: {
  onInspect: () => void;
  onNavigate: (target: Target) => void;
}) {
  const [network, setNetwork] = useState(false);
  const [rows, setRows] = useState(snapshot);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<Mode>("error");
  const [area, setArea] = useState<Area | "all">("all");
  const [live, setLive] = useState(true);
  const [feedback, setFeedback] = useState("");
  const [pageSize, setPageSize] = useState(25);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    if (!live || network) return;
    setRows(snapshot());
    const timer = setInterval(() => setRows(snapshot()), 1500);
    return () => clearInterval(timer);
  }, [live, network]);

  const diagnostics = buildDiagnostics(rows);
  const errors = diagnostics.filter((e) => e.severity === "error");
  const warnings = diagnostics.filter((e) => e.severity === "warning");
  const visible = diagnostics.filter(
    (e) =>
      (mode === "all" || e.severity === mode) &&
      (area === "all" || e.area === area) &&
      diagnosticMatches(e, query),
  );
  const choose = (value: Mode) => {
    setMode(value);
    setArea("all");
    setPageSize(25);
  };
  async function copy(value: unknown) {
    try {
      await navigator.clipboard.writeText(JSON.stringify(value, null, 2));
      setFeedback("Relatório copiado");
    } catch {
      setFeedback(
        "Não foi possível copiar. Verifique a permissão da área de transferência.",
      );
    }
  }

  return (
    <div className="x3-debug">
      <div className="x3-tabs" aria-label="Diagnóstico">
        <button
          aria-pressed={!network}
          data-state={!network ? "active" : "inactive"}
          onClick={() => setNetwork(false)}
        >
          Diagnóstico
        </button>
        <button
          aria-pressed={network}
          data-state={network ? "active" : "inactive"}
          onClick={() => setNetwork(true)}
        >
          Rede técnica
        </button>
      </div>
      {network ? (
        <NetworkPanel />
      ) : (
        <>
          <header className="x3-diagnostic-heading">
            <div>
              <h2>Diagnóstico da sessão</h2>
              <small>
                {live ? "Atualização automática" : "Atualização pausada"} ·
                últimos 250 registros
              </small>
            </div>
            <button aria-pressed={!live} onClick={() => setLive(!live)}>
              {live ? "Pausar" : "Retomar"}
            </button>
          </header>
          <div className="x3-diagnostic-stats">
            {(
              [
                ["error", "Falhas", errors.length],
                ["warning", "Atenção", warnings.length],
                ["all", "Tudo", diagnostics.length],
              ] as const
            ).map(([value, label, count]) => (
              <button
                key={value}
                data-severity={value}
                aria-pressed={mode === value}
                onClick={() => choose(value)}
              >
                <strong>{count}</strong>
                <small>{label}</small>
              </button>
            ))}
          </div>
          <div className="x3-diagnostic-filters">
            <label>
              Área
              <select
                value={area}
                onChange={(e) => {
                  setArea(e.target.value as Area | "all");
                  setPageSize(25);
                }}
              >
                <option value="all">Todas as áreas</option>
                {Object.entries(areaLabels).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Buscar
              <input
                type="search"
                placeholder="Operação ou erro"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPageSize(25);
                }}
              />
            </label>
          </div>
          <div className="x3-diagnostic-toolbar">
            <button
              onClick={() =>
                void copy({
                  schema: 1,
                  exportedAt: new Date().toISOString(),
                  diagnostics: visible,
                })
              }
            >
              Copiar relatório
            </button>
            <button onClick={onInspect}>Inspecionar</button>
            <button onClick={() => setConfirmClear(!confirmClear)}>
              Limpar
            </button>
          </div>
          {confirmClear && (
            <div className="x3-diagnostic-confirm">
              <p>Limpar somente os registros locais do Debug?</p>
              <button
                onClick={() => {
                  clearDebug();
                  setRows([]);
                  setConfirmClear(false);
                  setFeedback("Histórico local limpo");
                }}
              >
                Confirmar limpeza
              </button>
              <button onClick={() => setConfirmClear(false)}>Cancelar</button>
            </div>
          )}
          {feedback && <p role="status">{feedback}</p>}
          <small>
            {visible.length} {visible.length === 1 ? "resultado" : "resultados"}{" "}
            · mais recentes primeiro
          </small>
          {!visible.length && (
            <div className="x3-diagnostic-empty">
              <strong>
                {mode === "error" && !query && area === "all"
                  ? "Nenhuma falha registrada"
                  : "Nenhum resultado neste filtro"}
              </strong>
              <small>
                O histórico da sessão é limitado; ausência de falhas não
                confirma que todos os serviços estão funcionando.
              </small>
            </div>
          )}
          {visible.slice(0, pageSize).map((item) => (
            <DiagnosticCard
              key={item.key}
              item={item}
              onNavigate={onNavigate}
              copy={(value) => void copy(value)}
            />
          ))}
          {visible.length > pageSize && (
            <button onClick={() => setPageSize((n) => n + 25)}>
              Mostrar mais resultados
            </button>
          )}
        </>
      )}
    </div>
  );
}
