import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Undo2, Redo2 } from "lucide-react";
import { InputGroup } from "../components/ui/input-group";
import { QueryComposer } from "../../../packages/shared-ui/src/query/query-composer";
import { parseQueryBlocks } from "../../../packages/x-query/src/index.js";

function Fixture() {
  const [value, setValue] = useState("#typescript");

  return (
    <>
      <QueryComposer
        density="compact"
        value={value}
        onChange={setValue}
        label="Query"
        favorites={[]}
        hashtagHistory={[]}
        parse={parseQueryBlocks}
        Undo2={Undo2}
        Redo2={Redo2}
        InputGroup={InputGroup}
        renderQuerySuggestions={() => null}
        renderQueryTokens={({ tokens }) =>
          tokens.map((token) => <span key={token.start}>{token.value}</span>)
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
