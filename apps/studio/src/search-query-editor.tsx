import { useFavoriteTerms } from "./search-favorite-terms";
import { renderQueryTokens } from "./search-query-tokens";
import { parse } from "./search-compiler";
import { useId, useState } from "react";
import { useQueryHistory } from "../../../packages/shared-ui/src/query/use-query-history";
import { querySuggestions } from "../../../packages/shared-ui/src/query/query-suggestions";
import { useHashtags } from "./search-hashtags";
import { Undo2, Redo2 } from "lucide-react";
import { renderQuerySuggestions } from "./search-query-suggestions";
import type { List } from "./search-list-catalog";
import { tokenize } from "../../../packages/x-query/src/index.js";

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
        className="grid size-8 place-items-center rounded-md hover:bg-muted disabled:opacity-15"
      >
        <Undo2 className="size-4" />
      </button>
      <button
        type="button"
        aria-label="Refazer"
        disabled={!future.length}
        onClick={redo}
        className="grid size-8 place-items-center rounded-md hover:bg-muted disabled:opacity-15"
      >
        <Redo2 className="size-4" />
      </button>
    </div>
  );
}

function shouldShowSuggestions(raw: boolean, suggestions: readonly unknown[]) {
  return !raw && suggestions.length > 0;
}

function validateDraft(term: string) {
  const clean = term.trim();
  try {
    if (/^-?#/.test(clean) && !/^-?#[\p{L}\p{N}_]+$/u.test(clean))
      throw new Error("Hashtag inválida: use letras, números ou _.");
    if (clean.endsWith(":")) throw new Error("Informe o valor do operador.");
    if (!/^(OR|AND|NOT|\(|\))$/i.test(clean)) parse(clean);
  } catch (error) {
    return error instanceof Error ? error.message : "Termo inválido.";
  }
  return "";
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
  const [edit, setEdit] = useState<{
    start: number;
    end: number;
    source: string;
  } | null>(null);
  const { past, future, change, undo: undoHistory, redo: redoHistory } =
    useQueryHistory(value, onChange);
  function resetEditing() {
    setEdit(null);
    setDraft("");
  }
  function undo() {
    if (undoHistory()) resetEditing();
  }
  function redo() {
    if (redoHistory()) resetEditing();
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
    const error = validateDraft(term);
    if (error) {
      setFieldError(error);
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
            {renderQueryTokens({
              tokens,
              lists,
              value,
              change,
              onEdit: (next, term) => {
                setEdit(next);
                setDraft(term);
              },
            })}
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
        {renderQuerySuggestions({
          showTerms,
          showLists,
          termSuggestions,
          suggestions,
          options,
          active,
          match,
          lists,
          setDraft,
          append,
        })}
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
