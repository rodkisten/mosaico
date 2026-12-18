import { storageKey } from "./channel";
import { createMemoryHistory } from "@tanstack/react-router";
import { useSyncExternalStore } from "react";

export type ShellTab =
  | "settings"
  | "lists"
  | "debug"
  | "search"
  | "mosaico"
  | "relay";
export type ShellRoute = { tab: ShellTab; listId: string };
const tabs = ["settings", "lists", "debug", "search", "mosaico", "relay"];
function normalize(value: unknown): ShellRoute {
  const r = (
    value && typeof value === "object" ? value : {}
  ) as Partial<ShellRoute>;
  return {
    tab: tabs.includes(r.tab ?? "") ? r.tab! : "settings",
    listId:
      typeof r.listId === "string" && /^\d+$/.test(r.listId) ? r.listId : "",
  };
}
function restore() {
  try {
    return normalize(
      JSON.parse(
        sessionStorage.getItem(storageKey("x3:shell-route")) ?? "null",
      ),
    );
  } catch {
    return normalize(null);
  }
}
const path = (r: ShellRoute) =>
  "/" + r.tab + (r.listId ? "?listId=" + r.listId : "");
let current = restore();
export const shellHistory = createMemoryHistory({
  initialEntries: [path(current)],
});
const listeners = new Set<() => void>();
shellHistory.subscribe(() => {
  const loc = shellHistory.location;
  current = normalize({
    tab: loc.pathname.slice(1),
    listId: new URLSearchParams(loc.search).get("listId"),
  });
  try {
    sessionStorage.setItem(
      storageKey("x3:shell-route"),
      JSON.stringify(current),
    );
  } catch {}
  for (const listener of listeners) listener();
});
export function navigateShell(patch: Partial<ShellRoute>) {
  const next = normalize({ ...current, ...patch });
  if (path(next) !== path(current)) shellHistory.push(path(next));
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function useShellRoute() {
  return useSyncExternalStore(subscribe, () => current);
}
