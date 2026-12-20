import { useEffect, type Dispatch, type SetStateAction } from "react";
import { listRequest } from "./list-request";
import type { Sync } from "./sync-panel";
import type { User } from "./list-manager";

export function useListPolling(
  setUsers: Dispatch<SetStateAction<User[]>>,
  setOperations: Dispatch<SetStateAction<Sync[]>>,
  setRefreshes: Dispatch<SetStateAction<Sync[]>>,
  setStatus: Dispatch<SetStateAction<string>>,
  setBusy: Dispatch<SetStateAction<boolean>>,
) {
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      listRequest({ data: { action: "users" } }),
      listRequest({ data: { action: "operations" } }),
      listRequest({ data: { action: "refresh-history" } }),
    ])
      .then(([u, o, r]) => {
        if (cancelled) return;
        setUsers(u as User[]);
        setOperations(o as Sync[]);
        setRefreshes(r as Sync[]);
        setStatus("");
      })
      .catch(() => {
        if (!cancelled) setStatus("Não foi possível carregar os dados.");
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    const timer = setInterval(() => {
      void Promise.all([
        listRequest({ data: { action: "operations" } }),
        listRequest({ data: { action: "refresh-history" } }),
      ])
        .then(([o, r]) => {
          if (cancelled) return;
          setOperations(o as Sync[]);
          setRefreshes(r as Sync[]);
        })
        .catch(() => {});
    }, 10000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [setUsers, setOperations, setRefreshes, setStatus, setBusy]);
}
