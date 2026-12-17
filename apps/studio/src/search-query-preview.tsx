import { useEffect, useState } from "react";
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
