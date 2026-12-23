import { Popover, PopoverContent } from "../components/ui/popover";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Undo2, Redo2 } from "lucide-react";
import { InputGroup } from "../components/ui/input-group";
import { QueryComposer } from "../../../packages/shared-ui/src/query/query-composer";
import { parseQueryBlocks } from "../../../packages/x-query/src/index.js";
import { renderQueryTokens, renderQuerySuggestions } from "../src/DockComposer";
import type { List } from "../src/list-cache";

const lists: List[] = [
  {
    id: "1001",
    name: "TypeScript",
    ownership: "owned",
  },
  {
    id: "1002",
    name: "React",
    ownership: "owned",
  },
  {
    id: "1003",
    name: "Frontend",
    ownership: "external",
  },
];

function Fixture() {
  const [value, setValue] = useState("#typescript");
  const [favorites, setFavorites] = useState<string[]>([]);

  function toggleFavoriteTerm(term: string) {
    setFavorites((old) =>
      old.includes(term) ? old.filter((item) => item !== term) : [...old, term],
    );
  }

  return (
    <>
      <QueryComposer<List>
        density="compact"
        value={value}
        onChange={setValue}
        label="Query"
        lists={lists}
        favorites={favorites}
        hashtagHistory={["#typescript", "#react"]}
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
            toggleFavoriteTerm,
          })
        }
      />

      <output data-testid="query-value">{value}</output>
    </>
  );
}

const root = document.getElementById("fixture");

if (!root) {
  throw new Error("Fixture root missing");
}

createRoot(root).render(<Fixture />);
