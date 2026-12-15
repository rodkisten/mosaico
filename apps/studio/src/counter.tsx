"use client";

import { useState } from "react";

export function Counter() {
  const [count, setCount] = useState(0);
  return (
    <button
      type="button"
      className="rounded-full border border-zinc-700 px-4 py-2"
      onClick={() => setCount((value) => value + 1)}
    >
      Teste de hidratação: {count}
    </button>
  );
}
