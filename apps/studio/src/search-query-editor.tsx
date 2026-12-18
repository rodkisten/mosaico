import { useState } from "react";
import { Undo2, Redo2, ChevronDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
} from "@/components/ui/dropdown-menu";
import { ListAvatar } from "./search-list-avatar";
import type { List } from "./search-list-catalog";
import { tokenize } from "../../../packages/x-query/src/index.js";

export function QueryEditor({
  value,
  onChange,
  label,
  lists = [],
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  lists?: List[];
}) {
  const [draft, setDraft] = useState("");
  const [raw, setRaw] = useState(false);
  const [past, setPast] = useState<string[]>([]);
  const [future, setFuture] = useState<string[]>([]);
  const [edit, setEdit] = useState<{
    start: number;
    end: number;
    source: string;
  } | null>(null);
  function change(next: string) {
    if (next === value) return;
    setPast([...past.slice(-99), value]);
    setFuture([]);
    onChange(next);
  }
  function undo() {
    if (!past.length) return;
    setFuture([value, ...future]);
    onChange(past[past.length - 1]);
    setPast(past.slice(0, -1));
    setEdit(null);
    setDraft("");
  }
  function redo() {
    if (!future.length) return;
    setPast([...past.slice(-99), value]);
    onChange(future[0]);
    setFuture(future.slice(1));
    setEdit(null);
    setDraft("");
  }
  let tokens: ReturnType<typeof tokenize> = [];
  try {
    tokens = tokenize(value);
  } catch {
    return (
      <textarea
        aria-label={label}
        value={value}
        onChange={(e) => change(e.target.value)}
        className="field-sizing-content min-h-12 w-full rounded-xl border bg-background p-2 font-mono !text-base"
      />
    );
  }
  function append(term: string) {
    change(
      edit && edit.source === value
        ? value.slice(0, edit.start) + term.trim() + value.slice(edit.end)
        : [value.trim(), term.trim()].filter(Boolean).join(" "),
    );
    setEdit(null);
    setDraft("");
  }
  const match = /^(-?)list:(.*)$/i.exec(draft);
  const nativeTerms = [
    "filter:native_video",
    "-filter:replies",
    "-filter:retweets",
    "from:",
    "-from:",
    "list:",
    "-list:",
    "min_faves:",
    "min_retweets:",
    "min_replies:",
    "since:",
    "until:",
    "OR",
  ];
  const termSuggestions =
    !match && draft.trim()
      ? nativeTerms
          .filter(
            (term) =>
              term.toLowerCase().startsWith(draft.toLowerCase()) &&
              term !== draft,
          )
          .slice(0, 6)
      : [];
  const suggestions = match
    ? lists
        .filter((list) =>
          (list.name + " " + list.id)
            .toLowerCase()
            .includes(match[2].toLowerCase()),
        )
        .slice(0, 8)
    : [];
  return (
    <div
      className="space-y-1"
      onKeyDown={(e) => {
        if (!(e.metaKey || e.ctrlKey) || e.altKey || (!raw && draft)) return;
        if (e.key.toLowerCase() === "z" || e.key.toLowerCase() === "y") {
          e.preventDefault();
          if (e.shiftKey || e.key.toLowerCase() === "y") redo();
          else undo();
        }
      }}
    >
      <div className="flex justify-end gap-1">
        <button
          type="button"
          aria-label="Desfazer"
          disabled={!past.length}
          onClick={undo}
          className="grid size-8 place-items-center rounded-md hover:bg-muted disabled:opacity-30"
        >
          <Undo2 className="size-4" />
        </button>
        <button
          type="button"
          aria-label="Refazer"
          disabled={!future.length}
          onClick={redo}
          className="grid size-8 place-items-center rounded-md hover:bg-muted disabled:opacity-30"
        >
          <Redo2 className="size-4" />
        </button>
      </div>
      <div className="rounded-xl border bg-background p-2 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20">
        {raw ? (
          <textarea
            aria-label={label}
            value={value}
            onChange={(e) => change(e.target.value)}
            className="field-sizing-content min-h-12 w-full resize-none bg-transparent font-mono !text-base outline-none"
          />
        ) : (
          <div className="flex flex-wrap items-center gap-1">
            {tokens.map((token) => {
              const listMatch = /^(-?)list:(\d+)$/.exec(token.value);
              const list = listMatch
                ? lists.find((item) => item.id === listMatch[2])
                : undefined;
              const negative = token.value.startsWith("-");
              const operator = /^(OR|AND|NOT|\(|\))$/.test(token.value);
              return (
                <span
                  key={token.start}
                  className={
                    "inline-flex max-w-full items-center gap-1 rounded-full px-2 py-1 text-[13px] " +
                    (negative
                      ? "border border-dashed border-muted-foreground/40 bg-muted text-muted-foreground"
                      : operator
                        ? "text-muted-foreground"
                        : "border border-border bg-secondary text-secondary-foreground")
                  }
                >
                  {listMatch && <ListAvatar list={list} />}
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      className="flex min-w-0 items-center gap-1"
                      title={token.value}
                    >
                      <span className="truncate">
                        {listMatch && negative ? "− " : ""}
                        {list?.name ??
                          (listMatch
                            ? "Lista · " + listMatch[2].slice(-6)
                            : token.value)}
                      </span>
                      <ChevronDown className="size-3 shrink-0 opacity-50" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent className="w-48">
                      {listMatch && lists.length > 0 && (
                        <DropdownMenuSub>
                          <DropdownMenuSubTrigger>
                            Trocar lista
                          </DropdownMenuSubTrigger>
                          <DropdownMenuSubContent className="max-h-64 w-56 overflow-y-auto">
                            {lists.map((candidate) => (
                              <DropdownMenuItem
                                key={candidate.id}
                                disabled={candidate.id === listMatch[2]}
                                onClick={() =>
                                  change(
                                    value.slice(0, token.start) +
                                      listMatch[1] +
                                      "list:" +
                                      candidate.id +
                                      value.slice(token.end),
                                  )
                                }
                              >
                                <ListAvatar list={candidate} />
                                <span className="truncate">
                                  {candidate.name}
                                </span>
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuSubContent>
                        </DropdownMenuSub>
                      )}
                      <DropdownMenuItem
                        onClick={() => {
                          setEdit({
                            start: token.start,
                            end: token.end,
                            source: value,
                          });
                          setDraft(token.value);
                        }}
                      >
                        Editar termo
                      </DropdownMenuItem>
                      {!operator && (
                        <DropdownMenuItem
                          onClick={() =>
                            change(
                              value.slice(0, token.start) +
                                (negative
                                  ? token.value.slice(1)
                                  : "-" + token.value) +
                                value.slice(token.end),
                            )
                          }
                        >
                          {negative ? "Incluir" : "Excluir"}
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem
                        onClick={() => {
                          void navigator.clipboard
                            .writeText(token.value)
                            .catch(() => {});
                        }}
                      >
                        Copiar termo
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() =>
                          change(
                            value.slice(0, token.start) +
                              value.slice(token.end),
                          )
                        }
                      >
                        Remover
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <button
                    type="button"
                    aria-label={"Remover " + token.value}
                    onClick={() =>
                      change(
                        value.slice(0, token.start) + value.slice(token.end),
                      )
                    }
                  >
                    ×
                  </button>
                </span>
              );
            })}
            <input
              aria-label={label}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={edit ? "Editar termo…" : "Adicionar termo…"}
              className="min-w-24 flex-1 bg-transparent !text-base outline-none"
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === "Enter" && draft.trim()) {
                  e.preventDefault();
                  append(
                    suggestions[0] && match
                      ? match[1] + "list:" + suggestions[0].id
                      : draft,
                  );
                }
              }}
            />
            {draft.trim() && (
              <button
                type="button"
                className="rounded-full bg-muted px-2 py-1"
                onClick={() => append(draft)}
              >
                {edit ? "Salvar" : "+"}
              </button>
            )}
            {edit && (
              <button
                type="button"
                className="rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted"
                onClick={() => {
                  setEdit(null);
                  setDraft("");
                }}
              >
                Cancelar
              </button>
            )}
          </div>
        )}
        {!raw && termSuggestions.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1 border-t pt-2">
            {termSuggestions.map((term) => (
              <button
                type="button"
                key={term}
                className="rounded-md border bg-muted px-2 py-1 font-mono text-xs hover:bg-accent"
                onClick={() =>
                  term.endsWith(":") ? setDraft(term) : append(term)
                }
              >
                {term}
              </button>
            ))}
          </div>
        )}
        {suggestions.length > 0 && !raw && (
          <div className="mt-2 grid gap-1 border-t pt-2">
            {suggestions.map((list) => (
              <button
                type="button"
                key={list.id}
                className="flex items-center gap-2 rounded-lg p-2 text-left hover:bg-muted"
                onClick={() => append((match?.[1] ?? "") + "list:" + list.id)}
              >
                <ListAvatar list={list} />
                {list.name}
              </button>
            ))}
          </div>
        )}
      </div>
      <button
        type="button"
        className="text-xs text-muted-foreground"
        onClick={() => setRaw(!raw)}
      >
        {raw ? "Editor visual" : "Editar query original"}
      </button>
    </div>
  );
}
