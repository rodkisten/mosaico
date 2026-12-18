import { NativeLink } from "./NativeLink";
import { useEffect, useRef, useState } from "react";
import { accountId, read, save } from "./list-cache";
import {
  DEFAULT_TIMELINE,
  normalizeTimeline,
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
    <section className="xthree:flex xthree:flex-col xthree:gap-3 xthree:rounded-2xl xthree:border xthree:border-current/15 xthree:p-3">
      <div className="xthree:flex xthree:items-center xthree:justify-between">
        <strong>▶ Timeline da lista</strong>
        <button aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}>
          {expanded ? "Recolher" : "Filtros"}
        </button>
      </div>

      {expanded && (
        <>
          <div className="xthree:flex xthree:flex-wrap xthree:gap-2">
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
                className="xthree:rounded-full xthree:border xthree:border-current/20 xthree:px-3 xthree:py-2 xthree:text-xs xthree:aria-pressed:border-[#1d9bf0] xthree:aria-pressed:bg-[#1d9bf0]/10"
              >
                {pill.label} {pill.active ? "×" : "+"}
              </button>
            ))}
          </div>

          <div
            role="group"
            aria-label="Ordenação da timeline"
            className="xthree:flex xthree:rounded-full xthree:bg-current/5 xthree:p-1"
          >
            {[true, false].map((latest) => (
              <button
                key={String(latest)}
                disabled={!ready}
                aria-pressed={filters.latest === latest}
                onClick={() => update({ ...filters, latest })}
                className="xthree:flex-1 xthree:rounded-full xthree:px-3 xthree:py-2 xthree:aria-pressed:bg-[#1d9bf0] xthree:aria-pressed:text-white"
              >
                {latest ? "Recentes" : "Destaques"}
              </button>
            ))}
          </div>

          <code className="xthree:break-all xthree:rounded-xl xthree:bg-current/5 xthree:p-3 xthree:text-xs">
            {timelineQuery(id, filters)}
          </code>

          <div className="xthree:flex xthree:justify-between">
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
        <NativeLink
          href={timelineUrl(id, filters)}
          className="xthree:rounded-full xthree:bg-[#1d9bf0] xthree:px-4 xthree:py-3 xthree:text-center xthree:font-semibold xthree:text-white"
        >
          Ver timeline da lista ↗
        </NativeLink>
      )}
    </section>
  );
}
