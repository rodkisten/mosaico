import { useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryListAvatar } from "../src/QueryListAvatar";
import type { List } from "../src/list-cache";

const valid = "https://pbs.twimg.com/media/valid.png";
const broken = "https://pbs.twimg.com/media/broken.png";
const replacement = "https://pbs.twimg.com/media/replacement.png";

function Fixture() {
  const [list, setList] = useState<List>({
    id: "1001",
    name: "TypeScript",
    image: valid,
  });

  function update(image?: string) {
    setList({
      id: "1001",
      name: "TypeScript",
      image,
    });
  }

  return (
    <>
      <div data-testid="avatar">
        <QueryListAvatar list={list} />
      </div>

      <button onClick={() => update(valid)}>Valid</button>

      <button onClick={() => update(broken)}>Broken</button>

      <button onClick={() => update(replacement)}>Replacement</button>

      <button onClick={() => update()}>Missing</button>

      <button onClick={() => update("https://example.com/media/invalid.png")}>
        Invalid
      </button>
    </>
  );
}

const root = document.getElementById("fixture");

if (!root) {
  throw new Error("Fixture root missing");
}

createRoot(root).render(<Fixture />);
