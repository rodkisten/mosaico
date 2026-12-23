import type { ComponentType } from "react";
import { hashtagList, type QueryListOption } from "./query-suggestions";

export type QuerySuggestionProps<L extends QueryListOption> = {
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

type SuggestionUI<L extends QueryListOption> = {
  Hash: ComponentType<{ className?: string }>;
  ListAvatar: ComponentType<{ list?: L }>;
};

export function QuerySuggestions<L extends QueryListOption>({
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
  Hash,
  ListAvatar,
}: QuerySuggestionProps<L> & SuggestionUI<L>) {
  const activeOption = options[active];
  const prefix = match?.[1] ?? "";

  return (
    <>
      {showTerms && (
        <span className="flex min-w-0 flex-wrap gap-1">
          {termSuggestions.map((term) => {
            const isHashtag = /^-?#/.test(term);
            const list = isHashtag ? hashtagList(term, lists) : undefined;

            return (
              <button
                type="button"
                key={term}
                aria-label={term}
                data-query-suggestion={term}
                className={
                  "inline-flex min-h-7 min-w-0 items-center gap-1 rounded-md px-2 py-1 text-left text-xs hover:bg-accent pointer-coarse:min-h-11 " +
                  (activeOption === term
                    ? "bg-accent ring-1 ring-ring"
                    : "bg-muted")
                }
                onClick={() =>
                  term.endsWith(":") ? setDraft(term) : append(term)
                }
              >
                {isHashtag &&
                  (list ? (
                    <ListAvatar list={list} />
                  ) : (
                    <Hash className="inline size-3" />
                  ))}{" "}
                <span className="min-w-0 truncate">
                  {isHashtag ? term.replace(/^(-?)#/, "$1") : term}
                </span>
              </button>
            );
          })}
        </span>
      )}

      {showLists && (
        <span className="grid min-w-0 gap-0.5">
          {suggestions.map((list) => {
            const term = prefix + "list:" + list.id;

            return (
              <button
                type="button"
                key={list.id}
                className={
                  "flex min-h-8 min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted pointer-coarse:min-h-11 " +
                  (activeOption === term ? "bg-accent ring-1 ring-ring" : "")
                }
                onClick={() => append(term)}
              >
                <ListAvatar list={list} />
                <span className="min-w-0 truncate">{list.name}</span>
              </button>
            );
          })}
        </span>
      )}
    </>
  );
}
