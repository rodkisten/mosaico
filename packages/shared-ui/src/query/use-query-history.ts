import { useState } from "react";

export function useQueryHistory(
  value: string,
  onChange: (value: string) => void,
) {
  const [past, setPast] = useState<string[]>([]);
  const [future, setFuture] = useState<string[]>([]);

  function change(next: string) {
    if (next === value) return;
    setPast((current) => [...current.slice(-99), value]);
    setFuture([]);
    onChange(next);
  }

  function undo() {
    if (!past.length) return false;
    setFuture((current) => [value, ...current]);
    onChange(past[past.length - 1]);
    setPast((current) => current.slice(0, -1));
    return true;
  }

  function redo() {
    if (!future.length) return false;
    setPast((current) => [...current.slice(-99), value]);
    onChange(future[0]);
    setFuture((current) => current.slice(1));
    return true;
  }

  return { past, future, change, undo, redo };
}
