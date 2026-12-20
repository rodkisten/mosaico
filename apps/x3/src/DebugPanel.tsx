import * as Tabs from "@radix-ui/react-tabs";
import { NetworkPanel } from "./NetworkPanel";
import { useEffect, useState } from "react";
import { snapshot, clearDebug } from "./debug";

type Filter =
  | "all"
  | "error"
  | "mosaico"
  | "graphql"
  | "mutation"
  | "relay"
  | "lists"
  | "storage";
const filters: { id: Filter; label: string }[] = [
  { id: "all", label: "Tudo" },
  { id: "error", label: "Falhas" },
  { id: "mosaico", label: "Mosaico" },
  { id: "graphql", label: "GraphQL" },
  { id: "mutation", label: "Mutações" },
  { id: "relay", label: "Relay" },
  { id: "lists", label: "Listas" },
  { id: "storage", label: "Storage" },
];
type Row = ReturnType<typeof snapshot>[number];
const failed = (e: Row) => /error|fail|429|denied/i.test(e.status);
function matches(e: Row, filter: Filter) {
  if (filter === "all") return true;
  if (filter === "error") return failed(e);
  if (filter === "storage") return /indexeddb|storage/i.test(e.feature);
  if (filter === "lists")
    return /list|member/i.test(e.feature + " " + e.query + " " + e.detail);
  if (filter === "relay")
    return /relay|likes/i.test(e.feature + " " + e.query + " " + e.detail);
  if (filter === "mutation")
    return /mutation|retweet|favorite|memberadd|membershipremove|bookmark/i.test(
      e.feature + " " + e.query + " " + e.detail,
    );
  return e.feature.toLowerCase().includes(filter);
}

export function DebugPanel({ onInspect }: { onInspect: () => void }) {
  const [network, setNetwork] = useState(false);
  const [rows, setRows] = useState(snapshot);
  const [filter, setFilter] = useState("");
  const [category, setCategory] = useState<Filter>("error");
  const [live, setLive] = useState(true);
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    if (!live) return;
    setRows(snapshot());
    const timer = setInterval(() => setRows(snapshot()), 1000);
    return () => clearInterval(timer);
  }, [live]);
  const visible = rows.filter(
    (e) =>
      matches(e, category) &&
      (!filter ||
        JSON.stringify(e).toLowerCase().includes(filter.toLowerCase())),
  );
  const traces = new Map<string, Row[]>();
  const visibleTraceIds = new Set(
    visible
      .filter((e) =>
        ["mutation", "mosaico-trace", "mosaico-mutation"].includes(e.feature),
      )
      .map((e) => e.query),
  );
  for (const e of rows) {
    if (
      !visibleTraceIds.has(e.query) ||
      !["mutation", "mosaico-trace", "mosaico-mutation"].includes(e.feature)
    )
      continue;
    const group = traces.get(e.query) ?? [];
    group.push(e);
    traces.set(e.query, group);
  }
  const durations = rows
    .filter((e) => e.feature === "mutation" && e.status === "ok")
    .map((e) => Number(e.detail.match(/(\d+)ms$/)?.[1]))
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const p95 = durations.length
    ? durations[Math.ceil(durations.length * 0.95) - 1]
    : null;
  const errors = rows.filter(failed);
  const confirmed = rows.filter(
    (e) =>
      e.feature === "mosaico-sync" &&
      e.query === "sincronização confirmada" &&
      e.status === "ok",
  );
  const total = rows.reduce((n, e) => n + e.count, 0);
  async function copy(value: unknown) {
    try {
      await navigator.clipboard.writeText(JSON.stringify(value, null, 2));
      setFeedback("Relatório copiado");
    } catch {
      setFeedback("Não foi possível copiar");
    }
  }
  return (
    <div className="x3-debug xthree:flex xthree:min-w-0 xthree:flex-col xthree:gap-4">
      <section className="xthree:rounded-2xl xthree:border xthree:border-current/10 xthree:p-4">
        <div className="xthree:flex xthree:items-center xthree:justify-between">
          <div>
            <h2 className="xthree:text-xl xthree:font-bold">
              Central de diagnóstico
            </h2>
          </div>
          <button aria-pressed={live} onClick={() => setLive(!live)}>
            {live ? "● Ao vivo" : "Ⅱ Pausado"}
          </button>
        </div>
        <div className="xthree:mt-4 xthree:grid xthree:grid-cols-3 xthree:gap-2">
          {[
            ["Eventos", total, "all"],
            ["Falhas", errors.reduce((n, e) => n + e.count, 0), "error"],
            ["Sync OK", confirmed.reduce((n, e) => n + e.count, 0), "mosaico"],
          ].map(([label, count, id]) => (
            <button
              key={id}
              onClick={() => {
                setCategory(id as Filter);
                setNetwork(false);
              }}
              className="xthree:flex xthree:flex-col xthree:items-start xthree:rounded-xl xthree:bg-current/5 xthree:p-3"
            >
              <strong className="xthree:text-2xl xthree:tabular-nums">
                {count}
              </strong>
              <small>{label}</small>
            </button>
          ))}
        </div>
        <small className="xthree:mt-3 xthree:block xthree:opacity-60">
          Contadores da sessão · histórico limitado · P95{" "}
          {p95 === null ? "—" : p95 + " ms"}
        </small>
      </section>
      <Tabs.Root
        value={network ? "network" : "dom"}
        onValueChange={(v) => setNetwork(v === "network")}
      >
        <Tabs.List className="x3-tabs" aria-label="Diagnóstico">
          <Tabs.Trigger value="dom">Atividade</Tabs.Trigger>
          <Tabs.Trigger value="network">Rede</Tabs.Trigger>
        </Tabs.List>
      </Tabs.Root>
      {network ? (
        <NetworkPanel />
      ) : (
        <>
          <div className="xthree:flex xthree:flex-wrap xthree:gap-2">
            {filters.map((f) => (
              <button
                key={f.id}
                aria-pressed={category === f.id}
                onClick={() => setCategory(f.id)}
                className={
                  category === f.id
                    ? "xthree:rounded-full xthree:bg-[#1d9bf0] xthree:text-white"
                    : "xthree:rounded-full xthree:bg-current/5"
                }
              >
                {f.label}{" "}
                <small>{rows.filter((e) => matches(e, f.id)).length}</small>
              </button>
            ))}
          </div>
          <input
            aria-label="Buscar eventos"
            placeholder="Buscar operação, endpoint ou erro…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <div className="xthree:flex xthree:flex-wrap xthree:gap-2">
            <button onClick={onInspect}>Inspecionar</button>
            <button
              onClick={() =>
                void copy({
                  exportedAt: new Date().toISOString(),
                  events: rows,
                })
              }
            >
              Copiar relatório
            </button>
            <button
              onClick={() => {
                clearDebug();
                setRows([]);
                setFeedback("Histórico limpo");
              }}
            >
              Limpar
            </button>
          </div>
          {feedback && <small role="status">{feedback}</small>}
          <small className="xthree:opacity-60">
            {visible.length} registros · mais recentes primeiro
          </small>
          {!visible.length && (
            <div className="xthree:rounded-xl xthree:border xthree:border-current/10 xthree:p-6 xthree:text-center">
              Nenhum evento neste filtro
            </div>
          )}
          <div className="xthree:flex xthree:flex-col xthree:gap-2">
            {[...traces].map(([id, events]) => {
              const latest = events[0];
              const first = events[events.length - 1];
              return (
                <details
                  key={id}
                  data-status={latest.status}
                  className="x3-event xthree:rounded-xl xthree:border xthree:border-current/10 xthree:p-3"
                >
                  <summary className="xthree:cursor-pointer">
                    <strong>
                      {latest.feature === "mosaico-trace"
                        ? "Mosaico"
                        : "Operação X"}{" "}
                      · {latest.status}
                    </strong>
                    <small className="xthree:block xthree:opacity-60">
                      {first.detail || id.slice(0, 8)} · {events.length} etapas
                    </small>
                    <small className="xthree:block xthree:break-all">
                      {latest.detail}
                    </small>
                  </summary>
                  <ol className="xthree:mt-3 xthree:space-y-3 xthree:border-l xthree:border-current/20 xthree:pl-3">
                    {[...events].reverse().map((event, index) => (
                      <li key={index}>
                        <strong className="xthree:text-sm">
                          {event.status}
                        </strong>
                        <small className="xthree:block xthree:opacity-60">
                          {new Date(event.time).toLocaleTimeString()}
                        </small>
                        <small className="xthree:block xthree:break-all">
                          {event.detail}
                        </small>
                      </li>
                    ))}
                  </ol>
                  <button
                    onClick={() =>
                      void copy({ traceId: id, events: [...events].reverse() })
                    }
                  >
                    Copiar trace
                  </button>
                </details>
              );
            })}
            {visible
              .filter(
                (e) =>
                  !["mutation", "mosaico-trace", "mosaico-mutation"].includes(
                    e.feature,
                  ),
              )
              .map((e, i) => (
                <details
                  key={e.time + e.feature + e.query + i}
                  data-status={e.status}
                  className="x3-event xthree:rounded-xl xthree:border xthree:border-current/10 xthree:p-3"
                >
                  <summary className="xthree:cursor-pointer">
                    <span className="xthree:flex xthree:items-center xthree:gap-2">
                      <span
                        aria-hidden="true"
                        className={
                          failed(e)
                            ? "xthree:text-red-500"
                            : e.status === "ok"
                              ? "xthree:text-green-500"
                              : "xthree:text-sky-500"
                        }
                      >
                        ●
                      </span>
                      <strong className="xthree:flex-1 xthree:break-all">
                        {e.feature}
                      </strong>
                      <small>
                        {e.status} · ×{e.count}
                      </small>
                    </span>
                    <span className="xthree:mt-2 xthree:block xthree:break-all xthree:text-sm">
                      {e.query}
                    </span>
                    <small className="xthree:block xthree:opacity-60">
                      {new Date(e.time).toLocaleTimeString()}
                    </small>
                    {e.detail && (
                      <small className="xthree:mt-1 xthree:block xthree:break-all">
                        {e.detail}
                      </small>
                    )}
                  </summary>
                  <div className="xthree:mt-3 xthree:border-t xthree:border-current/10 xthree:pt-3">
                    <pre className="xthree:whitespace-pre-wrap xthree:break-all xthree:text-xs">
                      {JSON.stringify(e, null, 2)}
                    </pre>
                    <button onClick={() => void copy(e)}>Copiar evento</button>
                  </div>
                </details>
              ))}
          </div>
        </>
      )}
    </div>
  );
}
