import type { QueryPopoverUI } from "./query-popover-contract";
import {
  QueryInlineEditor,
  type QueryInlineRenderer,
} from "./query-inline-editor";
import { useId, useState, type ReactNode, type ComponentType } from "react";
import { tokenize } from "../../../x-query/src/index.js";
import { useQueryHistory } from "./use-query-history";
import { removeTokenRange } from "./token-style";
import { querySuggestions, type QueryListOption } from "./query-suggestions";

type Icon = ComponentType<{ className?: string }>;
type TokenProps<L> = {
  renderInlineEditor?: QueryInlineRenderer;
  tokens: ReturnType<typeof tokenize>;
  lists: L[];
  value: string;
  change: (value: string) => void;
  onEdit: (
    next: { start: number; end: number; source: string },
    term: string,
  ) => void;
};
type SuggestionProps<L> = {
  showTerms: boolean;
  showLists: boolean;
  termSuggestions: string[];
  suggestions: L[];
  options: string[];
  active: number;
  match: RegExpExecArray | null;
  lists: L[];
  setDraft: (term: string) => void;
  append: (term: string) => void;
};

function renderHistoryToolbar({
  past,
  future,
  undo,
  redo,
  Undo2,
  Redo2,
}: {
  Undo2: Icon;
  Redo2: Icon;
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

function validateDraft(term: string, parse: (term: string) => unknown) {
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

export function QueryComposer<L extends QueryListOption>({
  value,
  onChange,
  label,
  lists = [],
  favorites,
  hashtagHistory,
  parse,
  renderQueryTokens,
  renderQuerySuggestions,
  Undo2,
  Redo2,
  InputGroup,
  popover,
  density = "default",
}: {
  InputGroup: ComponentType<{ className?: string; children?: ReactNode }>;
  favorites: readonly string[];
  hashtagHistory: string[];
  parse: (term: string) => unknown;
  renderQueryTokens: (props: TokenProps<L>) => ReactNode;
  renderQuerySuggestions: (props: SuggestionProps<L>) => ReactNode;
  Undo2: Icon;
  Redo2: Icon;
  popover: QueryPopoverUI;
  value: string;
  onChange: (value: string) => void;
  label: string;
  lists?: L[];
  density?: "default" | "compact";
}) {
  const compact = density === "compact";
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
  const {
    past,
    future,
    change,
    undo: undoHistory,
    redo: redoHistory,
  } = useQueryHistory(value, onChange);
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
    const error = validateDraft(term, parse);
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
    edit && edit.source === value
      ? value.slice(0, edit.start) + " " + value.slice(edit.end)
      : value,
    lists,
    favorites,
    hashtagHistory,
  );
  const showTerms = shouldShowSuggestions(raw, termSuggestions);
  const showLists = shouldShowSuggestions(raw, suggestions);
  const suggestionView = renderQuerySuggestions({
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
  });
  const draftInput = (
    <input
      autoComplete="off"
      autoCapitalize="none"
      spellCheck={false}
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
      inputMode="text"
      enterKeyHint={edit ? "done" : "next"}
      className={
        (compact
          ? "h-8 min-w-0 flex-1 border-0! bg-transparent! px-1 shadow-none! text-base! outline-none"
          : "min-w-0 flex-1 bg-transparent !text-base outline-none") +
        " " +
        (fieldError ? "text-destructive" : "")
      }
      onKeyDown={(e) => {
        if (
          e.key === "Backspace" &&
          !draft &&
          !edit &&
          !e.nativeEvent.isComposing &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey
        ) {
          const previous = tokens.at(-1);

          if (previous) {
            e.preventDefault();

            change(removeTokenRange(value, previous));
          }

          return;
        }

        if (e.nativeEvent.isComposing) return;
        if (e.key === "Escape") {
          setEdit(null);
          setDraft("");
          return;
        }
        if (options.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
          e.preventDefault();
          setActive((index) =>
            index < 0
              ? e.key === "ArrowDown"
                ? 0
                : options.length - 1
              : (index + (e.key === "ArrowDown" ? 1 : -1) + options.length) %
                options.length,
          );
          return;
        }
        if (
          (e.key === "Enter" || (e.key === " " && !/^-?"/.test(draft))) &&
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
  );

  return (
    <div
      data-query-composer=""
      data-density={density}
      className={compact ? "space-y-1.5" : "space-y-1"}
      onKeyDown={(e) => {
        if (!(e.metaKey || e.ctrlKey) || e.altKey || (!raw && draft)) return;
        if (e.key.toLowerCase() === "z" || e.key.toLowerCase() === "y") {
          e.preventDefault();
          if (e.shiftKey || e.key.toLowerCase() === "y") redo();
          else undo();
        }
      }}
    >
      <div
        className={
          compact
            ? "flex items-center justify-end gap-1"
            : "flex items-center justify-between gap-2"
        }
      >
        {!compact && (
          <span className="text-xs font-medium text-muted-foreground">
            {label}
          </span>
        )}
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-pressed={raw}
            onClick={() => setRaw(!raw)}
            className="rounded-lg px-2 py-1 text-xs text-muted-foreground hover:bg-muted"
          >
            {raw ? "Visual" : compact ? "Raw" : "Query"}
          </button>
          {renderHistoryToolbar({ past, future, undo, redo, Undo2, Redo2 })}
        </div>
      </div>
      <InputGroup
        className={
          compact
            ? "h-auto! flex-col! items-stretch! gap-1.5 rounded-none! border-0! bg-transparent! p-1 shadow-none! ring-0!"
            : "!h-auto !flex-col !items-stretch gap-2 !rounded-xl !border-border p-3 focus-within:border-ring"
        }
      >
        {raw ? (
          <textarea
            aria-label={label}
            value={value}
            onChange={(e) => change(e.target.value)}
            className="field-sizing-content min-h-12 w-full resize-none bg-transparent font-mono !text-base outline-none"
          />
        ) : (
          <div
            className={
              compact
                ? "flex min-h-8 flex-wrap items-center gap-1"
                : "flex min-h-12 flex-wrap items-center gap-1.5"
            }
          >
            {renderQueryTokens({
              renderInlineEditor: (token) => {
                if (
                  !edit ||
                  token.start !== edit.start ||
                  token.end !== edit.end ||
                  value !== edit.source
                ) {
                  return undefined;
                }

                return (
                  <QueryInlineEditor
                    popover={popover}
                    suggestions={
                      showTerms || showLists ? suggestionView : undefined
                    }
                    actions={
                      <>
                        <button
                          type="button"
                          aria-label="Salvar termo"
                          title="Salvar termo"
                          disabled={!draft.trim()}
                          className="grid size-7 shrink-0 place-items-center rounded-md text-sm text-foreground hover:bg-muted disabled:opacity-30 pointer-coarse:size-11"
                          onClick={() => append(draft)}
                        >
                          ✓
                        </button>
                        <button
                          type="button"
                          aria-label="Cancelar edição"
                          title="Cancelar edição"
                          className="grid size-7 shrink-0 place-items-center rounded-md text-sm text-muted-foreground hover:bg-muted pointer-coarse:size-11"
                          onClick={resetEditing}
                        >
                          ×
                        </button>
                      </>
                    }
                  >
                    {draftInput}
                  </QueryInlineEditor>
                );
              },
              tokens,
              lists,
              value,
              change,
              onEdit: (next, term) => {
                setEdit(next);
                setDraft(term);
              },
            })}
            {!edit && draftInput}
            {!edit && draft.trim() && (
              <button
                type="button"
                className="rounded-full bg-muted px-2 py-1"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  append(draft);
                }}
              >
                +
              </button>
            )}
            {edit && edit.source !== value && (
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
        {!edit && suggestionView}
        <div
          className={
            compact
              ? "flex items-center justify-between gap-2 pt-1 text-xs text-muted-foreground"
              : "flex items-center justify-between gap-2 border-t pt-2 text-xs text-muted-foreground"
          }
        >
          <span>
            {tokens.length} {tokens.length === 1 ? "termo" : "termos"}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!value}
              className="rounded px-2 py-1 hover:bg-muted disabled:opacity-30"
              onClick={() =>
                void navigator.clipboard.writeText(value).catch(() => {})
              }
            >
              Copiar
            </button>
            <button
              type="button"
              disabled={!value && !draft}
              className="rounded px-2 py-1 hover:bg-muted disabled:opacity-30"
              onClick={() => {
                change("");
                resetEditing();
              }}
            >
              Limpar
            </button>
          </div>
        </div>
      </InputGroup>
    </div>
  );
}
