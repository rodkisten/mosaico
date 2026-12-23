import { Popover, PopoverContent } from "@/components/ui/popover";
import { InputGroup } from "@/components/ui/input-group";
import { useFavoriteTerms } from "./search-favorite-terms";
import { renderQueryTokens } from "./search-query-tokens";
import { parse } from "./search-compiler";
import { useHashtags } from "./search-hashtags";
import { Undo2, Redo2 } from "lucide-react";
import { renderQuerySuggestions } from "./search-query-suggestions";
import type { List } from "./search-list-catalog";
import { QueryComposer } from "../../../packages/shared-ui/src/query/query-composer";

export function QueryEditor(props: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  lists?: List[];
}) {
  const favorites = useFavoriteTerms();
  const history = useHashtags();
  return (
    <QueryComposer<List>
      {...props}
      favorites={favorites}
      hashtagHistory={history.map((entry) => entry.term)}
      parse={parse}
      renderQueryTokens={renderQueryTokens}
      renderQuerySuggestions={renderQuerySuggestions}
      Undo2={Undo2}
      Redo2={Redo2}
      InputGroup={InputGroup}
      popover={{ Root: Popover, Content: PopoverContent }}
    />
  );
}
