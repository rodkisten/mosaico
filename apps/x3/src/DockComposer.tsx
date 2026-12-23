import { Popover, PopoverContent } from "../components/ui/popover";
import type { QueryInlineRenderer } from "../../../packages/shared-ui/src/query/query-inline-editor";
import { QueryTokens } from "../../../packages/shared-ui/src/query/query-tokens";
import { QuerySuggestions } from "../../../packages/shared-ui/src/query/query-suggestions-view";
import { useSearch } from "./use-search";
import { toggleFavorite } from "./search-history";
import {
  Undo2,
  Redo2,
  Star,
  Hash,
  AtSign,
  UserRound,
  Reply,
  Check,
  Filter,
  CirclePlus,
  CircleMinus,
  Smartphone,
  Globe,
  ListFilter,
  Pencil,
  Copy,
  Trash2,
} from "lucide-react";
import { InputGroup } from "../components/ui/input-group";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
} from "../components/ui/dropdown-menu";
import type { ComponentProps } from "react";
import { QueryComposer } from "../../../packages/shared-ui/src/query/query-composer";
import { QueryTokenPill } from "../../../packages/shared-ui/src/query/query-token-pill";
import { parseQueryBlocks } from "../../../packages/x-query/src/index.js";
import type { List } from "./list-cache";
import { useQueryLists } from "./use-query-lists";
import { QueryListAvatar as ListAvatar } from "./QueryListAvatar";

const QueryMenuContent = (
  props: ComponentProps<typeof DropdownMenuContent>,
) => <DropdownMenuContent {...props} positionerClassName="z-[10001]!" />;
const QuerySubContent = (
  props: ComponentProps<typeof DropdownMenuSubContent>,
) => <DropdownMenuSubContent {...props} positionerClassName="z-[10002]!" />;
const ui = {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent: QueryMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent: QuerySubContent,
  Star,
  Hash,
  AtSign,
  UserRound,
  Reply,
  Check,
  Filter,
  CirclePlus,
  CircleMinus,
  Smartphone,
  Globe,
  ListFilter,
  Pencil,
  Copy,
  Trash2,
  ListAvatar,
};

import type { tokenize } from "../../../packages/x-query/src/index.js";

export function renderQueryTokens({
  tokens,
  lists,
  value,
  change,
  onEdit,
  renderInlineEditor,
  favorites,
  toggleFavoriteTerm,
}: {
  favorites: string[];
  toggleFavoriteTerm: (term: string) => void;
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
      density="compact"
      renderInlineEditor={renderInlineEditor}
      renderToken={(token) => (
        <QueryTokenPill
          density="compact"
          ui={ui}
          favorites={favorites}
          toggleFavoriteTerm={toggleFavoriteTerm}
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
export function renderQuerySuggestions({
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
}: {
  showTerms: boolean;
  showLists: boolean;
  termSuggestions: string[];
  suggestions: List[];
  options: string[];
  active: number;
  match: RegExpExecArray | null;
  lists: List[];
  setDraft: (term: string) => void;
  append: (term: string) => void;
}) {
  return (
    <QuerySuggestions
      showTerms={showTerms}
      showLists={showLists}
      termSuggestions={termSuggestions}
      suggestions={suggestions}
      options={options}
      active={active}
      match={match}
      lists={lists}
      setDraft={setDraft}
      append={append}
      Hash={Hash}
      ListAvatar={ListAvatar}
    />
  );
}

export function DockComposer({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { state, change, ready } = useSearch();
  const { lists } = useQueryLists();
  const favorites = Array.isArray(state.favorites) ? state.favorites : [];
  return (
    <QueryComposer<List>
      lists={lists}
      density="compact"
      value={value}
      onChange={onChange}
      label="Query"
      favorites={favorites}
      hashtagHistory={(Array.isArray(state.history)
        ? state.history
        : []
      ).flatMap((entry) =>
        typeof entry?.query === "string"
          ? (entry.query.match(/#[\p{L}\p{N}_]+/gu) ?? [])
          : [],
      )}
      parse={parseQueryBlocks}
      Undo2={Undo2}
      Redo2={Redo2}
      InputGroup={InputGroup}
      popover={{ Root: Popover, Content: PopoverContent }}
      renderQuerySuggestions={renderQuerySuggestions}
      renderQueryTokens={(props) =>
        renderQueryTokens({
          ...props,
          favorites,
          toggleFavoriteTerm: (term) => {
            if (ready) void change((old) => toggleFavorite(old, term));
          },
        })
      }
    />
  );
}
