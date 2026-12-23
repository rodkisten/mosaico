import type { QueryInlineRenderer } from "../../../packages/shared-ui/src/query/query-inline-editor";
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
  renderInlineEditor,
}: {
  tokens: ReturnType<typeof tokenize>;
  lists: List[];
  value: string;
  change: (value: string) => void;
  renderInlineEditor?: QueryInlineRenderer;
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
      renderInlineEditor={renderInlineEditor}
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
