import { useState, useRef, useEffect } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { NativePortal, useNativeLocation } from "./native-portal";
import { useQuery } from "@tanstack/react-query";
import { accountId, read, type List } from "./list-cache";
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
  const { data = [] } = useQuery({
    queryKey: ["native-search-lists", account],
    queryFn: () => read<List[]>("lists", [], account),
    enabled: Boolean(account),
  });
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
    <div className="xthree:grid xthree:gap-2 xthree:px-3 xthree:py-2 xthree:text-sm">
      <div
        aria-label="Query destacada"
        className="xthree:whitespace-pre-wrap xthree:break-all"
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
        <div role="status" className="xthree:text-xs">
          {[...new Set(issues.map((i) => i.message))].join(" · ")}
        </div>
      )}
      {selection.editable && (
        <div ref={picker} className="xthree:relative">
          <button
            ref={trigger}
            type="button"
            aria-expanded={open}
            aria-controls="x3-native-list-picker"
            onClick={() => setOpen((v) => !v)}
            className="xthree:rounded-full xthree:border xthree:border-current/20 xthree:px-3 xthree:py-2"
          >
            {lists.find((l) => l.id === selection.id)?.name ??
              "Lista #" + selection.id}{" "}
            ▾
          </button>
          {open && (
            <div
              id="x3-native-list-picker"
              className="xthree:mt-2 xthree:grid xthree:gap-2 xthree:rounded-2xl xthree:border xthree:border-current/20 xthree:p-2"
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
                className="xthree:w-full xthree:rounded-full xthree:border xthree:border-current/20 xthree:bg-transparent xthree:px-3 xthree:py-2"
              />
              <div ref={scroll} className="xthree:h-56 xthree:overflow-auto">
                <div
                  style={{
                    height: virtual.getTotalSize(),
                    position: "relative",
                  }}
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
                        style={{
                          position: "absolute",
                          top: 0,
                          left: 0,
                          width: "100%",
                          transform: "translateY(" + item.start + "px)",
                        }}
                        className="xthree:flex xthree:min-h-11 xthree:items-center xthree:justify-between xthree:rounded-lg xthree:px-3 xthree:text-left xthree:hover:bg-current/10"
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
