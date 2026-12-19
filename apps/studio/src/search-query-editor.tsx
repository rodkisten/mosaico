import { useFavoriteTerms } from "./search-favorite-terms";
import { QueryTokenPill } from "./search-query-token-pill";
import { parse } from "./search-compiler";
import { useId, useState } from "react";
import { hashtagList, hashtags, useHashtags } from "./search-hashtags";
import { Undo2, Redo2, Hash } from "lucide-react";
import { ListAvatar } from "./search-list-avatar";
import type { List } from "./search-list-catalog";
import { tokenize } from "../../../packages/x-query/src/index.js";

function suggestNativeTerms(
  draft: string,
  match: RegExpExecArray | null,
  nativeTerms: string[],
) {
  return !match && draft.trim()
    ? nativeTerms
        .filter(
          (term) =>
            term.toLowerCase().startsWith(draft.toLowerCase()) &&
            term !== draft,
        )
        .slice(0, 6)
    : [];
}

function querySuggestions(
  draft: string,
  value: string,
  lists: List[],
  favorites: readonly string[],
  history: string[],
) {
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
    "AND",
  ];
  const hashtagMatch = /^(-?)#(.*)$/u.exec(draft);
  const existing = new Set(hashtags(value));
  const candidates = [...new Set([...history, ...favorites.flatMap(hashtags)])];
  const termSuggestions = hashtagMatch
    ? candidates
        .filter(
          (term) =>
            !existing.has(term) &&
            term.startsWith("#" + hashtagMatch[2].toLowerCase()),
        )
        .slice(0, 8)
        .map((term) => hashtagMatch[1] + term)
    : suggestNativeTerms(draft, match, [
        ...new Set([...favorites, ...nativeTerms]),
      ]);
  const suggestions = match
    ? lists
        .filter((list) =>
          (list.name + " " + list.id)
            .toLowerCase()
            .includes(match[2].toLowerCase()),
        )
        .slice(0, 8)
    : [];
  const options = match
    ? suggestions.map((list) => match[1] + "list:" + list.id)
    : termSuggestions;
  return { match, suggestions, termSuggestions, options };
}

function renderHistoryToolbar({
  past,
  future,
  undo,
  redo,
}: {
  past: string[];
  future: string[];
  undo: () => void;
  redo: () => void;
}) {
  return (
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
  );
}

function shouldShowSuggestions(raw: boolean, suggestions: readonly unknown[]) {
  return !raw && suggestions.length > 0;
}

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
  const favorites = useFavoriteTerms();
  const hashtagHistory = useHashtags();
  const [draft, updateDraft] = useState("");
  const [fieldError, setFieldError] = useState("");
  const errorId = useId();
  const [active, setActive] = useState(-1);
  function setDraft(next: string) {
    updateDraft(next);
    setFieldError("");
    setActive(-1);
  }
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
    if (!term.trim()) return;
    if (edit && edit.source !== value) {
      setFieldError("A query mudou. Cancele a edição.");
      return;
    }
    const clean = term.trim();
    try {
      if (/^-?#/.test(clean) && !/^-?#[\p{L}\p{N}_]+$/u.test(clean))
        throw new Error("Hashtag inválida: use letras, números ou _.");
      if (clean.endsWith(":")) throw new Error("Informe o valor do operador.");
      if (!/^(OR|AND|NOT|\(|\))$/i.test(clean)) parse(clean);
    } catch (error) {
      setFieldError(error instanceof Error ? error.message : "Termo inválido.");
      return;
    }
    change(
      edit && edit.source === value
        ? value.slice(0, edit.start) + term.trim() + value.slice(edit.end)
        : [value.trim(), term.trim()].filter(Boolean).join(" "),
    );
    setEdit(null);
    setDraft("");
  }
  const { match, suggestions, termSuggestions, options } = querySuggestions(
    draft,
    value,
    lists,
    favorites,
    hashtagHistory.map((entry) => entry.term),
  );
  const showTerms = shouldShowSuggestions(raw, termSuggestions);
  const showLists = shouldShowSuggestions(raw, suggestions);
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
      {renderHistoryToolbar({ past, future, undo, redo })}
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
            {tokens.map((token, index) => (
              <div key={token.start} className="contents">
                {index > 0 &&
                  !/^(AND|OR|NOT|\))$/i.test(token.value) &&
                  !/^(AND|OR|NOT|\()$/i.test(tokens[index - 1].value) && (
                    <button
                      type="button"
                      className="rounded-md px-1.5 py-1 text-xs font-semibold text-muted-foreground hover:bg-muted"
                      title="Alternar operador lógico"
                      onClick={() => {
                        const previous = tokens[index - 1];
                        const authors =
                          /^from:/i.test(previous.value) &&
                          /^from:/i.test(token.value);
                        change(
                          value.slice(0, previous.end) +
                            (authors ? " AND " : " OR ") +
                            value.slice(token.start),
                        );
                      }}
                    >
                      {/^from:/i.test(tokens[index - 1].value) &&
                      /^from:/i.test(token.value)
                        ? "OR"
                        : "AND"}
                    </button>
                  )}
                <QueryTokenPill
                  key={token.start}
                  token={token}
                  lists={lists}
                  value={value}
                  change={change}
                  onEdit={(next) => {
                    setEdit(next);
                    setDraft(token.value);
                  }}
                />
              </div>
            ))}
            <input
              aria-label={label}
              value={draft}
              aria-invalid={!!fieldError}
              aria-describedby={fieldError ? errorId : undefined}
              onChange={(e) => {
                const next = e.target.value;
                setDraft(next);
                if (
                  !(e.nativeEvent as InputEvent).isComposing &&
                  /\s$/.test(next) &&
                  next.trim() &&
                  !/^-?"/.test(next.trim())
                )
                  append(next.trim());
              }}
              placeholder={edit ? "Editar termo…" : "Adicionar termo…"}
              className={
                "min-w-24 flex-1 bg-transparent !text-base outline-none " +
                (fieldError ? "text-destructive" : "")
              }
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === "Escape") {
                  setEdit(null);
                  setDraft("");
                  return;
                }
                if (
                  options.length &&
                  (e.key === "ArrowDown" || e.key === "ArrowUp")
                ) {
                  e.preventDefault();
                  setActive((index) =>
                    index < 0
                      ? e.key === "ArrowDown"
                        ? 0
                        : options.length - 1
                      : (index +
                          (e.key === "ArrowDown" ? 1 : -1) +
                          options.length) %
                        options.length,
                  );
                  return;
                }
                if (
                  (e.key === "Enter" ||
                    (e.key === " " && !/^-?"/.test(draft))) &&
                  draft.trim()
                ) {
                  e.preventDefault();
                  const selected =
                    e.key === "Enter" ? (options[active] ?? draft) : draft;
                  if (selected.endsWith(":")) setDraft(selected);
                  else append(selected);
                }
              }}
            />
            {draft.trim() && (
              <button
                type="button"
                className="rounded-full bg-muted px-2 py-1"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  append(draft);
                }}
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
        {fieldError && (
          <p
            id={errorId}
            role="alert"
            className="mt-1 text-xs text-destructive"
          >
            {fieldError}
          </p>
        )}
        {showTerms && (
          <div className="mt-2 flex flex-wrap gap-1 border-t pt-2">
            {termSuggestions.map((term) => (
              <button
                type="button"
                key={term}
                className={
                  "rounded-md border px-2 py-1 font-mono text-xs hover:bg-accent " +
                  (options[active] === term
                    ? "bg-accent ring-1 ring-ring"
                    : "bg-muted")
                }
                onClick={() =>
                  term.endsWith(":") ? setDraft(term) : append(term)
                }
              >
                {/^-?#/.test(term) &&
                  (hashtagList(term, lists) ? (
                    <ListAvatar list={hashtagList(term, lists)} />
                  ) : (
                    <Hash className="inline size-3" />
                  ))}{" "}
                {term}
              </button>
            ))}
          </div>
        )}
        {showLists && (
          <div className="mt-2 grid gap-1 border-t pt-2">
            {suggestions.map((list) => (
              <button
                type="button"
                key={list.id}
                className={
                  "flex items-center gap-2 rounded-lg p-2 text-left hover:bg-muted " +
                  (options[active] === (match?.[1] ?? "") + "list:" + list.id
                    ? "bg-accent ring-1 ring-ring"
                    : "")
                }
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
