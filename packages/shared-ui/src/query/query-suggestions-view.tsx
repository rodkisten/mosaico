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
        <span className="mt-2 flex flex-wrap gap-1 border-t pt-2">
          {termSuggestions.map((term) => {
            const isHashtag = /^-?#/.test(term);
            const list = isHashtag ? hashtagList(term, lists) : undefined;

            return (
              <button
                type="button"
                key={term}
                className={
                  "rounded-md border px-2 py-1 font-mono text-xs hover:bg-accent " +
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
                {term}
              </button>
            );
          })}
        </span>
      )}

      {showLists && (
        <span className="mt-2 grid gap-1 border-t pt-2">
          {suggestions.map((list) => {
            const term = prefix + "list:" + list.id;

            return (
              <button
                type="button"
                key={list.id}
                className={
                  "flex items-center gap-2 rounded-lg p-2 text-left hover:bg-muted " +
                  (activeOption === term ? "bg-accent ring-1 ring-ring" : "")
                }
                onClick={() => append(term)}
              >
                <ListAvatar list={list} />
                {list.name}
              </button>
            );
          })}
        </span>
      )}
    </>
  );
}
