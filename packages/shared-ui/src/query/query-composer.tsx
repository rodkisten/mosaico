export const defaultComposerStyles = {
  "composer1": "flex justify-end gap-1",
  "composer2": "grid size-8 place-items-center rounded-md hover:bg-muted disabled:opacity-15",
  "composer3": "size-4",
  "composer4": "grid size-8 place-items-center rounded-md hover:bg-muted disabled:opacity-15",
  "composer5": "size-4",
  "composer6": "field-sizing-content min-h-12 w-full rounded-xl border bg-background p-2 font-mono !text-base",
  "composer7": "space-y-1",
  "composer8": "flex items-center justify-between gap-2",
  "composer9": "text-xs font-medium text-muted-foreground",
  "composer10": "flex items-center gap-1",
  "composer11": "rounded-lg px-2 py-1 text-xs text-muted-foreground hover:bg-muted",
  "composer12": "!h-auto !flex-col !items-stretch gap-2 !rounded-xl !border-border p-3 focus-within:border-ring",
  "composer13": "field-sizing-content min-h-12 w-full resize-none bg-transparent font-mono !text-base outline-none",
  "composer14": "flex min-h-12 flex-wrap items-center gap-1.5",
  "composer15": "rounded-full bg-muted px-2 py-1",
  "composer16": "rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted",
  "composer17": "mt-1 text-xs text-destructive",
  "composer18": "flex items-center justify-between gap-2 border-t pt-2 text-xs text-muted-foreground",
  "composer19": "flex items-center gap-2",
  "composer20": "rounded px-2 py-1 hover:bg-muted disabled:opacity-30",
  "composer21": "rounded px-2 py-1 hover:bg-muted disabled:opacity-30",
  "composerInput": "min-w-24 flex-1 bg-transparent !text-base outline-none",
  "composerError": "text-destructive"
};
export type QueryComposerStyles = typeof defaultComposerStyles;
import { useId, useState, type ReactNode, type ComponentType } from "react";
import { tokenize } from "../../../x-query/src/index.js";
import { useQueryHistory } from "./use-query-history";
import { querySuggestions, type QueryListOption } from "./query-suggestions";

type Icon = ComponentType<{ className?: string }>;
type TokenProps<L> = {
  tokens: ReturnType<typeof tokenize>;
  lists: L[];
  value: string;
  change: (value: string) => void;
  onEdit: (next: { start: number; end: number; source: string }, term: string) => void;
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
  styles,
}: {
  styles: QueryComposerStyles;
  Undo2: Icon;
  Redo2: Icon;
  past: string[];
  future: string[];
  undo: () => void;
  redo: () => void;
}) {
  return (
    <div className={styles.composer1}>
      <button
        type="button"
        aria-label="Desfazer"
        disabled={!past.length}
        onClick={undo}
        className={styles.composer2}
      >
        <Undo2 className={styles.composer3} />
      </button>
      <button
        type="button"
        aria-label="Refazer"
        disabled={!future.length}
        onClick={redo}
        className={styles.composer4}
      >
        <Redo2 className={styles.composer5} />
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
  classNames,
}: {
  classNames?: Partial<QueryComposerStyles>;
  InputGroup: ComponentType<{ className?: string; children?: ReactNode }>;
  favorites: readonly string[];
  hashtagHistory: string[];
  parse: (term: string) => unknown;
  renderQueryTokens: (props: TokenProps<L>) => ReactNode;
  renderQuerySuggestions: (props: SuggestionProps<L>) => ReactNode;
  Undo2: Icon;
  Redo2: Icon;
  value: string;
  onChange: (value: string) => void;
  label: string;
  lists?: L[];
}) {
  const styles = { ...defaultComposerStyles, ...classNames };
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
        className={styles.composer6}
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
    value,
    lists,
    favorites,
    hashtagHistory,
  );
  const showTerms = shouldShowSuggestions(raw, termSuggestions);
  const showLists = shouldShowSuggestions(raw, suggestions);
  return (
    <div
      className={styles.composer7}
      onKeyDown={(e) => {
        if (!(e.metaKey || e.ctrlKey) || e.altKey || (!raw && draft)) return;
        if (e.key.toLowerCase() === "z" || e.key.toLowerCase() === "y") {
          e.preventDefault();
          if (e.shiftKey || e.key.toLowerCase() === "y") redo();
          else undo();
        }
      }}
    >
      <div className={styles.composer8}>
        <span className={styles.composer9}>{label}</span>
        <div className={styles.composer10}>
          <button type="button" aria-pressed={raw} onClick={() => setRaw(!raw)}
            className={styles.composer11}>
            {raw ? "Visual" : "Query"}
          </button>
          {renderHistoryToolbar({ past, future, undo, redo, Undo2, Redo2, styles })}
        </div>
      </div>
      <InputGroup className={styles.composer12}>
        {raw ? (
          <textarea
            aria-label={label}
            value={value}
            onChange={(e) => change(e.target.value)}
            className={styles.composer13}
          />
        ) : (
          <div className={styles.composer14}>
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
                styles.composerInput + " " + (fieldError ? styles.composerError : "")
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
                className={styles.composer15}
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
                className={styles.composer16}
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
            className={styles.composer17}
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
        <div className={styles.composer18}>
          <span>{tokens.length} {tokens.length === 1 ? "termo" : "termos"}</span>
          <div className={styles.composer19}>
            <button type="button" disabled={!value} className={styles.composer20} onClick={() => void navigator.clipboard.writeText(value).catch(() => {})}>Copiar</button>
            <button type="button" disabled={!value && !draft} className={styles.composer21} onClick={() => { change(""); resetEditing(); }}>Limpar</button>
          </div>
        </div>
      </InputGroup>
    </div>
  );
}
