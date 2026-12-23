import { QuerySuggestions } from "../../../packages/shared-ui/src/query/query-suggestions-view";
import { Hash } from "lucide-react";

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
