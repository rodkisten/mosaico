import { NativeLink } from "./NativeLink";
import { useEffect, useRef, useState } from "react";
import { accountId, read, save } from "./list-cache";
import {
  DEFAULT_TIMELINE,
  normalizeTimeline,
  timelineDeepLink,
  timelineQuery,
  timelineUrl,
  type TimelineFilters,
} from "./timeline";

export function TimelinePanel({ id }: { id: string }) {
  const [filters, setFilters] = useState<TimelineFilters>(DEFAULT_TIMELINE);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  const owner = useRef("");
  const writes = useRef(Promise.resolve());

  useEffect(() => {
    let active = true;
    const account = accountId();

    owner.current = account;
    setReady(false);
    setFilters(DEFAULT_TIMELINE);
    setError("");

    void read("timeline:" + id, DEFAULT_TIMELINE, account)
      .then((value) => {
        if (!active || account !== accountId()) return;
        setFilters(normalizeTimeline(value));
        setReady(true);
      })
      .catch((error) => {
        if (active) setError(String(error));
      });

    return () => {
      active = false;
    };
  }, [id]);

  function update(next: TimelineFilters) {
    if (!ready || owner.current !== accountId()) return;

    const account = owner.current;
    setFilters(next);
    setCopied(false);

    writes.current = writes.current
      .catch(() => {})
      .then(() => save("timeline:" + id, next, account))
      .catch((error) => setError(String(error)));
  }

  const pills = [
    { key: "video", label: "Vídeos nativos", active: filters.video },
    { key: "reposts", label: "Sem retweets", active: !filters.reposts },
    { key: "replies", label: "Sem respostas", active: !filters.replies },
  ] as const;

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-current/15 p-3">
      <div className="flex items-center justify-between">
        <strong>▶ Timeline da lista</strong>
        <button aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}>
          {expanded ? "Recolher" : "Filtros"}
        </button>
      </div>

      {expanded && (
        <>
          <div className="flex flex-wrap gap-2">
            {pills.map((pill) => (
              <button
                key={pill.key}
                disabled={!ready}
                aria-pressed={pill.active}
                onClick={() =>
                  update({
                    ...filters,
                    [pill.key]: !filters[pill.key],
                  })
                }
                className="rounded-full border border-current/20 px-3 py-2 text-xs aria-pressed:border-[#1d9bf0] aria-pressed:bg-[#1d9bf0]/10"
              >
                {pill.label} {pill.active ? "×" : "+"}
              </button>
            ))}
          </div>

          <div
            role="group"
            aria-label="Ordenação da timeline"
            className="flex rounded-full bg-current/5 p-1"
          >
            {[true, false].map((latest) => (
              <button
                key={String(latest)}
                disabled={!ready}
                aria-pressed={filters.latest === latest}
                onClick={() => update({ ...filters, latest })}
                className="flex-1 rounded-full px-3 py-2 aria-pressed:bg-[#1d9bf0] aria-pressed:text-white"
              >
                {latest ? "Recentes" : "Destaques"}
              </button>
            ))}
          </div>

          <code className="break-all rounded-xl bg-current/5 p-3 text-xs">
            {timelineQuery(id, filters)}
          </code>

          <div className="flex justify-between">
            <button disabled={!ready} onClick={() => update(DEFAULT_TIMELINE)}>
              Restaurar padrão
            </button>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    timelineQuery(id, filters),
                  );
                  setCopied(true);
                } catch (error) {
                  setError(String(error));
                }
              }}
            >
              {copied ? "✓ Copiada" : "Copiar query"}
            </button>
          </div>
        </>
      )}

      {error && <small role="alert">{error}</small>}

      {ready && (
        <div className="flex flex-col gap-2">
          <NativeLink
            href={timelineDeepLink(id, filters)}
            className="rounded-full bg-[#1d9bf0] px-4 py-3 text-center font-semibold text-white"
          >
            Abrir no app do X ↗
          </NativeLink>

          <NativeLink
            href={timelineUrl(id, filters)}
            className="rounded-full border border-current/20 px-4 py-3 text-center text-sm font-medium"
          >
            Ver timeline no navegador ↗
          </NativeLink>
        </div>
      )}
    </section>
  );
}
