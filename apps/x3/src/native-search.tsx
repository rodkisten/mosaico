import type { CSSProperties as VirtualCSSProperties } from "react";
import { queryListOptions } from "./use-query-lists";
import { useState, useRef, useEffect } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { NativePortal, useNativeLocation } from "./native-portal";
import { useQuery } from "@tanstack/react-query";
import { accountId } from "./list-cache";
import {
  listSelection,
  replaceList,
  lex,
  diagnostics,
  tokenColor,
} from "./search-tokens";

function SearchControls({
  query,
  account,
}: {
  query: string;
  account: string;
}) {
  const [filter, setFilter] = useState("");
  const [open, setOpen] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const selection = listSelection(query);
  const issues = diagnostics(query);
  const { data = [] } = useQuery(queryListOptions(account));
  const lists = data.filter(
    (l) => l.ownership === "owned" && /^\d+$/.test(l.id),
  );
  const visible = lists.filter(
    (l) =>
      l.id === selection.id ||
      l.name.toLowerCase().includes(filter.toLowerCase()) ||
      l.id.includes(filter),
  );
  const virtual = useVirtualizer({
    count: visible.length,
    getScrollElement: () => scroll.current,
    estimateSize: () => 44,
    overscan: 5,
    getItemKey: (i) => visible[i].id,
  });
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (e.target instanceof Node && !picker.current?.contains(e.target))
        setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  function choose(id: string) {
    const url = new URL(location.href);
    if (
      account !== accountId() ||
      url.pathname !== "/search" ||
      url.searchParams.get("q") !== query
    )
      return;
    url.searchParams.set("q", replaceList(query, id));
    location.assign(url.href);
  }
  return (
    <div className="grid gap-2 px-3 py-2 text-sm">
      <div
        aria-label="Query destacada"
        className="whitespace-pre-wrap break-all"
      >
        {lex(query).map((token) => {
          const issue = issues.find(
            (i) => i.start < token.end && i.end > token.start,
          );
          return (
            <span
              key={token.start}
              title={issue?.message}
              style={{
                color: tokenColor(token.text),
                textDecoration: issue
                  ? "underline wavy " +
                    (issue.severity === "error" ? "#f87171" : "#fbbf24")
                  : undefined,
              }}
            >
              {token.text}
            </span>
          );
        })}
      </div>
      {issues.length > 0 && (
        <div role="status" className="text-xs">
          {[...new Set(issues.map((i) => i.message))].join(" · ")}
        </div>
      )}
      {selection.editable && (
        <div ref={picker} className="relative">
          <button
            ref={trigger}
            type="button"
            aria-expanded={open}
            aria-controls="x3-native-list-picker"
            onClick={() => setOpen((v) => !v)}
            className="rounded-full border border-current/20 px-3 py-2"
          >
            {lists.find((l) => l.id === selection.id)?.name ??
              "Lista #" + selection.id}{" "}
            ▾
          </button>
          {open && (
            <div
              id="x3-native-list-picker"
              className="mt-2 grid gap-2 rounded-2xl border border-current/20 p-2"
            >
              <input
                autoFocus
                aria-label="Filtrar listas"
                placeholder="Buscar lista…"
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  scroll.current?.scrollTo({ top: 0 });
                }}
                className="w-full rounded-full border border-current/20 bg-transparent px-3 py-2"
              />
              <div ref={scroll} className="h-56 overflow-auto">
                <div
                  className="relative h-[var(--x3-virtual-height)]"
                  style={
                    {
                      "--x3-virtual-height": `${virtual.getTotalSize()}px`,
                    } as VirtualCSSProperties
                  }
                >
                  {virtual.getVirtualItems().map((item) => {
                    const list = visible[item.index];
                    return (
                      <button
                        key={list.id}
                        type="button"
                        ref={virtual.measureElement}
                        data-index={item.index}
                        aria-pressed={list.id === selection.id}
                        onClick={() => choose(list.id)}
                        style={
                          {
                            "--x3-virtual-offset": `${item.start}px`,
                          } as VirtualCSSProperties
                        }
                        className="flex min-h-11 items-center justify-between rounded-lg px-3 text-left hover:bg-current/10 absolute top-0 left-0 w-full translate-y-[var(--x3-virtual-offset)]"
                      >
                        <span>{list.name}</span>
                        {list.id === selection.id && <span>✓</span>}
                      </button>
                    );
                  })}
                </div>
                {!visible.length && <p>Nenhuma lista encontrada.</p>}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function NativeSearch({ enabled }: { enabled: boolean }) {
  const url = useNativeLocation();
  const query = new URLSearchParams(url.split("?")[1] ?? "").get("q") ?? "";
  const account = accountId();
  return (
    <NativePortal
      enabled={Boolean(
        enabled && url.split("?")[0] === "/search" && query && account,
      )}
      selector='[data-testid="primaryColumn"] form:has([data-testid="SearchBox_Search_Input"])'
      name="native-search"
    >
      <SearchControls key={account} query={query} account={account} />
    </NativePortal>
  );
}
