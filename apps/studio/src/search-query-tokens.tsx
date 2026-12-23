import { QueryTokens } from "../../../packages/shared-ui/src/query/query-tokens";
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
  return (
    <QueryTokens
      tokens={tokens}
      value={value}
      change={change}
      density="default"
      renderToken={(token) => (
        <QueryTokenPill
          key={token.start}
          token={token}
          lists={lists}
          value={value}
          change={change}
          onEdit={(next) => onEdit(next, token.value)}
        />
      )}
    />
  );
}
