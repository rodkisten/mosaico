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
  ListAvatar,
};
function hashtagList(term: string, lists: List[]) {
  return lists.find(
    (l) => l.name.toLowerCase() === term.replace(/^-?#/, "").toLowerCase(),
  );
}
import type { tokenize } from "../../../packages/x-query/src/index.js";

export function renderQueryTokens({
  tokens,
  lists,
  value,
  change,
  onEdit,
  favorites,
  toggleFavoriteTerm,
}: {
  favorites: string[];
  toggleFavoriteTerm: (term: string) => void;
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
            className="rounded px-1 text-[10px] font-medium text-muted-foreground hover:bg-muted"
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
    </div>
  ));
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
    <>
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
    </>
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
