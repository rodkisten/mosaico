import { useState } from "react";
import { ListAvatar } from "./search-list-avatar";
import type { List } from "./search-list-catalog";
import { tokenize } from "../../../packages/x-query/src/index.js";

export function QueryEditor({ value, onChange, label, lists = [] }: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  lists?: List[];
}) {
  const [draft, setDraft] = useState("");
  const [raw, setRaw] = useState(false);
  let tokens: ReturnType<typeof tokenize> = [];
  try {
    tokens = tokenize(value);
  } catch {
    return <textarea aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="field-sizing-content min-h-12 w-full rounded-xl border bg-background p-2 font-mono !text-base" />;
  }
  function append(term: string) {
    onChange([value.trim(), term.trim()].filter(Boolean).join(" "));
    setDraft("");
  }
  const match = /^(-?)list:(.*)$/i.exec(draft);
  const suggestions = match ? lists.filter((list) => (list.name + " " + list.id).toLowerCase().includes(match[2].toLowerCase())).slice(0, 8) : [];
  return (
    <div className="space-y-1">
      <div className="rounded-xl border bg-background p-2 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20">
        {raw ? (
          <textarea aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="field-sizing-content min-h-12 w-full resize-none bg-transparent font-mono !text-base outline-none" />
        ) : (
          <div className="flex flex-wrap items-center gap-1">
            {tokens.map((token) => {
              const listMatch = /^(-?)list:(\d+)$/.exec(token.value);
              const list = listMatch ? lists.find((item) => item.id === listMatch[2]) : undefined;
              const negative = token.value.startsWith("-");
              const operator = /^(OR|AND|NOT|\(|\))$/.test(token.value);
              return (
                <span key={token.start} className={"inline-flex max-w-full items-center gap-1 rounded-full px-2 py-1 text-[13px] " + (negative ? "border border-dashed border-muted-foreground/40 bg-muted text-muted-foreground" : operator ? "text-muted-foreground" : "border border-border bg-secondary text-secondary-foreground")}>
                  {listMatch && <ListAvatar list={list} />}
                  <button type="button" className="min-w-0 truncate" title={token.value} onClick={() => {
                    setRaw(true);
                  }}>{list?.name ?? (listMatch ? "Lista · " + listMatch[2].slice(-6) : token.value)}</button>
                  <button type="button" aria-label={"Remover " + token.value} onClick={() => onChange(value.slice(0, token.start) + value.slice(token.end))}>×</button>
                </span>
              );
            })}
            <input aria-label={label} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Adicionar termo…" className="min-w-24 flex-1 bg-transparent !text-base outline-none" onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter" && draft.trim()) {
                e.preventDefault();
                append(suggestions[0] && match ? match[1] + "list:" + suggestions[0].id : draft);
              }
            }} />
            {draft.trim() && <button type="button" className="rounded-full bg-muted px-2 py-1" onClick={() => append(draft)}>+</button>}
          </div>
        )}
        {suggestions.length > 0 && !raw && <div className="mt-2 grid gap-1 border-t pt-2">{suggestions.map((list) => <button type="button" key={list.id} className="flex items-center gap-2 rounded-lg p-2 text-left hover:bg-muted" onClick={() => append((match?.[1] ?? "") + "list:" + list.id)}><ListAvatar list={list} />{list.name}</button>)}</div>}
      </div>
      <button type="button" className="text-xs text-muted-foreground" onClick={() => setRaw(!raw)}>{raw ? "Editor visual" : "Editar query original"}</button>
    </div>
  );
}
