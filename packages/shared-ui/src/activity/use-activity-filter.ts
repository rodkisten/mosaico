import { useEffect, useState } from "react";
import { createResilientStorage } from "../storage/resilient-storage";
import {
  normalizeActivityFilter,
  type ActivityFilter,
} from "./activity-filter";

const storage = createResilientStorage();

function key(account: string, surface: string) {
  return `mosaico:activity-filter:v1:${surface}:${account}`;
}

export function useActivityFilter(account: string, surface: string) {
  const scope = key(account, surface);
  const [state, setState] = useState(() => ({
    scope,
    value: normalizeActivityFilter(storage.read(scope)),
  }));

  const value =
    state.scope === scope
      ? state.value
      : normalizeActivityFilter(storage.read(scope));

  useEffect(() => {
    if (state.scope !== scope) {
      setState({
        scope,
        value: normalizeActivityFilter(storage.read(scope)),
      });
    }
  }, [scope, state.scope]);

  function setFilter(next: ActivityFilter) {
    if (!account) return;

    storage.write(scope, next);
    setState({ scope, value: next });
  }

  return {
    filter: account ? value : ("all" as const),
    setFilter,
  };
}
