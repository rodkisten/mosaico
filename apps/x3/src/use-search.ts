import { useEffect, useState } from "react";
import { accountId } from "./list-cache";
import {
  emptySearchState,
  readSearch,
  updateSearch,
  type SearchState,
} from "./search-repository";
import { debug } from "./debug";
export function useSearch() {
  const [account, setAccount] = useState(accountId);
  const [loaded, setLoaded] = useState("");
  const [state, setState] = useState(emptySearchState);
  const [error, setError] = useState("");
  useEffect(() => {
    const timer = setInterval(() => setAccount(accountId()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    let active = true;
    setLoaded("");
    setState(emptySearchState());
    if (account)
      void readSearch(account)
        .then((value) => {
          if (active && account === accountId()) {
            setState(value);
            setLoaded(account);
          }
        })
        .catch((e) => {
          if (active) setError(String(e));
          debug("search", "error", "read", String(e));
        });
    return () => {
      active = false;
    };
  }, [account]);
  async function change(update: (value: SearchState) => SearchState) {
    if (!account || loaded !== account || account !== accountId()) return false;
    try {
      await updateSearch(account, update);
      const value = await readSearch(account);
      if (account !== accountId()) return false;
      setState(value);
      setError("");
      return true;
    } catch (e) {
      setError(String(e));
      debug("search", "error", "persist", String(e));
      return false;
    }
  }
  return {
    state,
    change,
    error,
    ready: Boolean(account && loaded === account && account === accountId()),
  };
}
