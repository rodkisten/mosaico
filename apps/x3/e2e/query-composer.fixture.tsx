import { useState } from "react";
import { createRoot } from "react-dom/client";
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

import { QueryComposer } from "../../../packages/shared-ui/src/query/query-composer";

import { QueryTokenPill } from "../../../packages/shared-ui/src/query/query-token-pill";

import { parseQueryBlocks } from "../../../packages/x-query/src/index.js";

import { QueryListAvatar } from "../src/QueryListAvatar";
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
];

const ui = {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
  Star,
  Hash,
  AtSign,
  UserRound,
  Reply,
  Check,
  Filter,
  ListAvatar: QueryListAvatar,
};

function Fixture() {
  const [value, setValue] = useState("#typescript");
  const [favorites, setFavorites] = useState<string[]>([]);

  return (
    <>
      <QueryComposer<List>
        density="compact"
        value={value}
        onChange={setValue}
        label="Query"
        lists={lists}
        favorites={favorites}
        hashtagHistory={[]}
        parse={parseQueryBlocks}
        Undo2={Undo2}
        Redo2={Redo2}
        InputGroup={InputGroup}
        renderQuerySuggestions={() => null}
        renderQueryTokens={({ tokens, value, change, onEdit, lists }) =>
          tokens.map((token) => (
            <QueryTokenPill
              key={token.start}
              density="compact"
              ui={ui}
              token={token}
              lists={lists}
              value={value}
              change={change}
              favorites={favorites}
              toggleFavoriteTerm={(term) =>
                setFavorites((old) =>
                  old.includes(term)
                    ? old.filter((item) => item !== term)
                    : [...old, term],
                )
              }
              onEdit={(next) => onEdit(next, token.value)}
            />
          ))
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
