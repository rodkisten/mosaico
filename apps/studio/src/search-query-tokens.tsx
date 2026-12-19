import { QueryTokenPill } from "./search-query-token-pill";
import type { List } from "./search-list-catalog";
import type { tokenize } from "../../../packages/x-query/src/index.js";

export function renderQueryTokens({
  tokens,
  lists,
  value,
  change,
  onEdit,
}: {
  tokens: ReturnType<typeof tokenize>;
  lists: List[];
  value: string;
  change: (value: string) => void;
  onEdit: (
    next: { start: number; end: number; source: string },
    term: string,
  ) => void;
}) {
  return tokens.map((token, index) => (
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
                /^from:/i.test(previous.value) && /^from:/i.test(token.value);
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
        onEdit={(next) => onEdit(next, token.value)}
      />
    </div>
  ));
}
