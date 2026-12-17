import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listRequest } from "./list-request";
import { diagnosticSpans, tokenize } from "../../../packages/x-query/src/index.js";

type List = { id: string; name: string; member_count: number };

export function useSearchLists() {
  const [lists, setLists] = useState<List[]>([]);
  const [status, setStatus] = useState("loading");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setStatus("loading");
    listRequest({ data: { action: "lists" } })
      .then((data) => {
        if (!active) return;
        if (!Array.isArray(data)) throw new Error("Invalid lists");
        setLists(data as List[]);
        setStatus("ready");
      })
      .catch(() => {
        if (active) setStatus("error");
      });
    return () => { active = false; };
  }, [revision]);
  return { lists, status, retry: () => setRevision((n) => n + 1) };
}

export function ListPicker({
  catalog, value, onChange,
}: {
  catalog: ReturnType<typeof useSearchLists>;
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const { lists, status, retry } = catalog;
  return (
    <details className="rounded-xl border p-3">
      <summary className="cursor-pointer text-sm font-medium">
        {value.length} listas excluídas
      </summary>
      <div className="mt-3 space-y-2">
        <div className="flex flex-wrap gap-2">
          {value.map((id) => (
            <Button key={id} size="sm" variant="secondary"
              onClick={() => onChange(value.filter((v) => v !== id))}>
              {lists.find((l) => l.id === id)?.name ?? "Lista não identificada"} ×
            </Button>
          ))}
        </div>
        <Input placeholder="Buscar listas" value={search}
          onChange={(e) => setSearch(e.target.value)} />
        {status === "loading" && <p role="status">Carregando listas…</p>}
        {status === "error" && (
          <Button variant="outline" onClick={retry}>Falha ao carregar. Tentar novamente</Button>
        )}
        <div className="max-h-64 space-y-2 overflow-y-auto">
          {lists.filter((l) => l.name.toLowerCase().includes(search.toLowerCase()))
            .map((l) => (
              <label key={l.id} className="flex items-center gap-3 rounded-lg p-2">
                <input type="checkbox" checked={value.includes(l.id)}
                  onChange={(e) => onChange(e.target.checked
                    ? [...value, l.id] : value.filter((id) => id !== l.id))} />
                <span className="flex-1">{l.name}</span>
                <span className="text-xs text-muted-foreground">{l.member_count}</span>
              </label>
            ))}
        </div>
      </div>
    </details>
  );
}

export function QueryPreview({ query, lists }: { query: string; lists: List[] }) {
  let tokens: ReturnType<typeof tokenize> = [];
  try { tokens = tokenize(query); } catch { return <p>{query}</p>; }
  const issues = diagnosticSpans(query);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1 rounded-xl bg-muted p-3 text-sm">
        {tokens.map((token) => {
          const list = /^(-?)list:(\d+)$/.exec(token.value);
          const color = /^-/.test(token.value) ? "text-rose-400"
            : /^(AND|OR|NOT)$/i.test(token.value) ? "text-violet-400"
            : /^#/.test(token.value) ? "text-sky-400"
            : /^"/.test(token.value) ? "text-emerald-400"
            : /:/.test(token.value) ? "text-orange-400" : "";
          return list ? (
            <span key={token.start} className="rounded-md border px-2 py-1 text-xs">
              {list[1] ? "Excluir: " : "Lista: "}
              {lists.find((l) => l.id === list[2])?.name ?? "Não identificada"}
            </span>
          ) : <span key={token.start} className={color}>{token.value}</span>;
        })}
      </div>
      {issues.map((issue, i) => (
        <p key={i} className={issue.severity === "error" ? "text-red-400" : "text-amber-400"}>
          {issue.message}. {issue.suggestion}
        </p>
      ))}
    </div>
  );
}

export function QueryEditor({
  value, onChange, label, lists = [],
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  lists?: List[];
}) {
  const editor = useRef<HTMLTextAreaElement>(null);
  const [caret, setCaret] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const match = /(?:^|[\\s(])(-?list:)([^\\s()]*)$/i.exec(value.slice(0, caret));
  const suggestions = match && !dismissed ? lists.filter((l) => (l.name + " " + l.id).toLowerCase().includes(match[2].toLowerCase())).slice(0, 8) : [];
  function insert(id: string) {
    if (!match) return;
    const start = caret - match[1].length - match[2].length;
    const end = caret + (value.slice(caret).match(/^[^\\s()]*/)?.[0].length ?? 0);
    const term = match[1] + id + " ";
    onChange(value.slice(0, start) + term + value.slice(end));
    setDismissed(true);
    requestAnimationFrame(() => {
      editor.current?.focus();
      editor.current?.setSelectionRange(start + term.length, start + term.length);
      setCaret(start + term.length);
    });
  }
  const [scroll, setScroll] = useState({ top: 0, left: 0 });
  let tokens: ReturnType<typeof tokenize> = [];
  try { tokens = tokenize(value); } catch { /* Preserve invalid input. */ }
  let cursor = 0;
  const parts = tokens.map((token) => {
    const gap = value.slice(cursor, token.start);
    cursor = token.end;
    const color = /^-/.test(token.value) ? "text-rose-400"
      : /^(AND|OR|NOT)$/i.test(token.value) ? "text-violet-400"
      : /^#/.test(token.value) ? "text-sky-400"
      : /^"/.test(token.value) ? "text-emerald-400"
      : /:/.test(token.value) ? "text-orange-400" : "";
    return (
      <span key={token.start}>
        {gap}<span className={color}>{token.value}</span>
      </span>
    );
  });
  const typography = "box-border w-full whitespace-pre-wrap break-words p-3 font-mono text-base leading-6";
  return (
    <div className="space-y-1">
    <div className="relative h-32 overflow-hidden rounded-xl border bg-background focus-within:ring-2 focus-within:ring-ring">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className={typography} style={{ transform: `translate(${-scroll.left}px, ${-scroll.top}px)` }}>
          {parts}{value.slice(cursor)}{"\n"}
        </div>
      </div>
      <textarea ref={editor} aria-label={label} value={value}
        onChange={(e) => { setCaret(e.target.selectionStart); setDismissed(false); onChange(e.target.value); }}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
        onKeyDown={(e) => { if (e.key === "Escape") setDismissed(true); }}
        onScroll={(e) => setScroll({ top: e.currentTarget.scrollTop, left: e.currentTarget.scrollLeft })}
        spellCheck={false} autoCapitalize="off" autoCorrect="off"
        className={typography + " relative h-full resize-none bg-transparent text-transparent caret-foreground outline-none selection:bg-orange-500/30"}
      />
    </div>
    {suggestions.length > 0 && (
      <div className="rounded-xl border bg-popover p-2 shadow-md">
        <p className="px-2 py-1 text-xs text-muted-foreground">
          {match?.[1].startsWith("-") ? "Excluir lista" : "Incluir lista"}
        </p>
        {suggestions.map((list) => (
          <button key={list.id} type="button"
            className="flex w-full items-center justify-between rounded-lg p-2 text-left hover:bg-muted"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => insert(list.id)}>
            <span>{list.name}</span>
            <span className="text-xs text-muted-foreground">{list.member_count}</span>
          </button>
        ))}
      </div>
    )}
    </div>
  );
}
