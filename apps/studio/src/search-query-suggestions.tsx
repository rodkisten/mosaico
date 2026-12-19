import { Hash } from "lucide-react";
import { hashtagList } from "./search-hashtags";
import { ListAvatar } from "./search-list-avatar";
import type { List } from "./search-list-catalog";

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
