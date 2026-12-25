import { QueryHighlight } from "./QueryHighlight";
import { nativeHashtag } from "./native-hashtag-identity";
import { readQueryDockOpen, writeQueryDockOpen } from "./query-dock-storage";
import { buildXSearchDestination } from "../../../packages/shared-ui/src/navigation/x-destination";
import { debug } from "./debug";
import {
  Hash,
  ChevronUp,
  ChevronDown,
  Plus,
  Minus,
  X,
  Search,
  ExternalLink,
  Trash2,
  Pencil,
  Check,
} from "lucide-react";
import { DockComposer } from "./DockComposer";
import { Component, type ReactNode, useEffect, useState, useRef } from "react";
import { accountId } from "./list-cache";
import { readQueryDraft, writeQueryDraft } from "./query-draft-storage";
import { navigateNative } from "./native-navigation";
import { tokenize } from "../../../packages/x-query/src/index.js";
import {
  replaceTokenRange,
  removeTokenRange,
} from "../../../packages/shared-ui/src/query/token-style";

const selector = 'a[href*="/hashtag/"], a[href*="/search?q="]';
function hashtag(anchor: HTMLAnchorElement) {
  return nativeHashtag(anchor.textContent ?? "", anchor.href) ?? "";
}
function tokens(value: string) {
  try {
    return tokenize(value);
  } catch {
    return [];
  }
}
function matching(value: string, tag: string) {
  return tokens(value).find(
    (t) => t.value.replace(/^-/, "").toLowerCase() === tag.toLowerCase(),
  );
}

class ComposerBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    debug("search", "error", "query-composer", error.message);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function HashtagDock({ enabled }: { enabled: boolean }) {
  const [account, setAccount] = useState(accountId);
  const [query, setQuery] = useState("");
  const [loaded, setLoaded] = useState("");
  const [open, setOpen] = useState(false);
  const [tag, setTag] = useState("");
  const [anchor, setAnchor] = useState<HTMLAnchorElement | null>(null);
  const [position, setPosition] = useState({ left: 8, top: 8 });
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const timer = setInterval(() => setAccount(accountId()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    setOpen(readQueryDockOpen(account));
    setTag("");
    setAnchor(null);
    setQuery(readQueryDraft(account));
    setLoaded(account);
  }, [account]);
  const ready = enabled && !!account && loaded === account;
  useEffect(() => {
    if (ready && accountId() === account) {
      writeQueryDockOpen(account, open);
    }
  }, [ready, account, open]);

  function change(next: string) {
    if (!ready || accountId() !== account) return;
    writeQueryDraft(account, next);
    setQuery(next);
  }
  useEffect(() => {
    if (!ready) return;
    const click = (event: MouseEvent) => {
      if (
        accountId() !== account ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey ||
        event.button !== 0
      )
        return;
      const anchor =
        event.target instanceof Element
          ? event.target.closest<HTMLAnchorElement>(selector)
          : null;
      const term = anchor && hashtag(anchor);
      if (!term || !anchor?.closest("article")) return;
      event.preventDefault();
      event.stopPropagation();
      setTag(term);
      setAnchor(anchor);
    };
    document.addEventListener("click", click, true);
    return () => document.removeEventListener("click", click, true);
  }, [ready, account]);
  useEffect(() => {
    if (!ready) return;
    const selectedTags = new Map(
      tokens(query)
        .filter((t) => /^-?#[\p{L}\p{N}_]+$/u.test(t.value))
        .map((t) => [
          t.value.replace(/^-/, "").toLowerCase(),
          t.value.startsWith("-") ? "exclude" : "include",
        ]),
    );
    const paint = () => {
      for (const anchor of document.querySelectorAll<HTMLAnchorElement>(
        selector,
      )) {
        const term = hashtag(anchor);
        const polarity =
          anchor.closest("article") && selectedTags.get(term.toLowerCase());
        if (polarity) anchor.dataset.x3QueryTag = polarity;
        else delete anchor.dataset.x3QueryTag;
      }
    };
    let frame = 0;
    const observer = new MutationObserver((records) => {
      if (
        records.every(
          (record) =>
            record.target instanceof Element &&
            record.target.closest("#x3-root"),
        )
      )
        return;
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          paint();
        });
    });
    paint();
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      document
        .querySelectorAll<HTMLElement>("[data-x3-query-tag]")
        .forEach((el) => delete el.dataset.x3QueryTag);
    };
  }, [ready, query]);
  useEffect(() => {
    if (!ready || !anchor) return;
    const place = () => {
      if (!anchor.isConnected) {
        setAnchor(null);
        return;
      }
      const rect = anchor.getBoundingClientRect();
      const width = menu.current?.offsetWidth ?? 280;
      const height = menu.current?.offsetHeight ?? 240;
      setPosition({
        left: Math.max(8, Math.min(rect.left, innerWidth - width - 8)),
        top: Math.max(8, Math.min(rect.bottom + 6, innerHeight - height - 8)),
      });
    };
    const outside = (e: PointerEvent) => {
      if (
        e.target instanceof Node &&
        !menu.current?.contains(e.target) &&
        !anchor.contains(e.target)
      )
        setAnchor(null);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setAnchor(null);
        anchor.focus();
      }
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [ready, anchor]);
  if (!ready) return null;
  const selected = matching(query, tag);
  function condition(negative: boolean) {
    const next = (negative ? "-" : "") + tag;
    change(
      selected
        ? replaceTokenRange(query, selected, next)
        : [query.trim(), next].filter(Boolean).join(" "),
    );
  }
  const actionClass =
    "xthree:!flex xthree:!w-full xthree:!items-center xthree:!justify-start xthree:!gap-2 xthree:!min-h-9 xthree:!h-auto xthree:!rounded-lg xthree:!border-0 xthree:!bg-transparent xthree:!px-2 xthree:!py-1.5 xthree:!text-sm xthree:!font-normal xthree:hover:bg-white/10 xthree:disabled:opacity-30";
  const iconClass = "xthree:size-4 xthree:shrink-0";
  return (
    <aside className="x3-surface fixed bottom-20 left-3 z-[9999] max-w-[calc(100vw-1.5rem)] p-1 bg-[var(--x3-bg)] text-[color:var(--x3-fg)]">
      <style>
        {
          '[data-x3-query-tag="include"]{background:#10b98133!important;border-radius:4px}[data-x3-query-tag="exclude"]{background:#ef444433!important;border-radius:4px}'
        }
      </style>
      <button
        type="button"
        aria-expanded={open}
        className="xthree:!flex xthree:!items-center xthree:!gap-2 xthree:!border-0 xthree:!bg-transparent xthree:!rounded-lg xthree:!px-2.5 xthree:!py-1.5 xthree:!min-h-9 xthree:!text-xs"
        onClick={() => {
          setAnchor(null);
          setOpen((v) => !v);
        }}
      >
        <Hash className={iconClass} /> Query{" "}
        <span className="xthree:rounded-full xthree:bg-white/10 xthree:px-1.5">
          {tokens(query).length}
        </span>
        {open ? (
          <ChevronDown className={iconClass} />
        ) : (
          <ChevronUp className={iconClass} />
        )}
      </button>
      {!open && query.trim() && (
        <button
          type="button"
          aria-label="Expandir query"
          className="flex min-h-9 max-w-64 items-center rounded-md px-2 text-left hover:bg-current/10"
          onClick={() => setOpen(true)}
        >
          <QueryHighlight query={query} density="compact" />
        </button>
      )}
      {anchor && (
        <div
          ref={menu}
          role="dialog"
          aria-label={"Opções de " + tag}
          className="x3-surface fixed z-[10000] grid w-56 max-w-[calc(100vw-16px)] gap-0.5 p-1.5 max-h-[70dvh] overflow-y-auto bg-[var(--x3-bg)] text-[color:var(--x3-fg)]"
          style={position}
        >
          <div className="flex items-center justify-between gap-2 px-2 py-1">
            <strong className="truncate text-sm">{tag}</strong>
            <button
              type="button"
              aria-label="Fechar"
              className="xthree:!border-0 xthree:!bg-transparent xthree:!p-1 xthree:!min-h-0"
              onClick={() => setAnchor(null)}
            >
              <X className={iconClass} />
            </button>
          </div>
          <button
            className={actionClass}
            aria-pressed={!!selected && !selected.value.startsWith("-")}
            onClick={() => condition(false)}
          >
            <Plus className={iconClass} />
            Incluir{" "}
            {selected && !selected.value.startsWith("-") && (
              <Check className={iconClass} />
            )}
          </button>
          <button
            className={actionClass}
            aria-pressed={!!selected?.value.startsWith("-")}
            onClick={() => condition(true)}
          >
            <Minus className={iconClass} />
            Excluir{" "}
            {selected?.value.startsWith("-") && <Check className={iconClass} />}
          </button>
          <button
            className={actionClass}
            disabled={!selected}
            onClick={() =>
              selected && change(removeTokenRange(query, selected))
            }
          >
            <X className={iconClass} />
            Remover termo
          </button>
          <div className="my-1 border-t border-current/10" />
          <button
            className={actionClass}
            disabled={!query.trim()}
            onClick={() => {
              setAnchor(null);
              void navigateNative(
                "/search?" + new URLSearchParams({ q: query, f: "live" }),
              );
            }}
          >
            <Search className={iconClass} />
            Pesquisar
          </button>
          <button
            className={actionClass}
            disabled={!query.trim()}
            onClick={() =>
              location.assign(buildXSearchDestination(query, true).app)
            }
          >
            <ExternalLink className={iconClass} />
            Abrir no app
          </button>
          <button
            className={actionClass}
            onClick={() => {
              setAnchor(null);
              setOpen(true);
            }}
          >
            <Pencil className={iconClass} />
            Editar query
          </button>
          <div className="my-1 border-t border-current/10" />
          <button
            className={actionClass}
            disabled={!query}
            onClick={() => {
              change("");
              setAnchor(null);
            }}
          >
            <Trash2 className={iconClass} />
            Limpar query
          </button>
        </div>
      )}
      {open && (
        <div className="grid w-80 max-w-full max-h-[65dvh] overflow-y-auto gap-2 p-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium">Query Builder</span>
            <button
              type="button"
              aria-label="Fechar Query Builder"
              className="grid size-9 place-items-center rounded-md hover:bg-current/10"
              onClick={() => setOpen(false)}
            >
              <X className="size-4" />
            </button>
          </div>
          <ComposerBoundary
            fallback={
              <textarea
                aria-label="Query"
                className="w-full rounded-lg border border-current/20 bg-transparent p-2 text-base"
                value={query}
                onChange={(e) => change(e.target.value)}
              />
            }
          >
            <DockComposer value={query} onChange={change} />
          </ComposerBoundary>
          <div className="flex items-center gap-2 border-t border-current/10 pt-2">
            <button
              type="button"
              data-slot="query-search-action"
              aria-label="Pesquisar"
              disabled={!query.trim()}
              className="flex min-h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-foreground px-3 text-sm font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-30"
              onClick={() =>
                void navigateNative(
                  "/search?" + new URLSearchParams({ q: query, f: "live" }),
                )
              }
            >
              <Search className="size-4" />
              Pesquisar
            </button>
            <button
              type="button"
              data-slot="query-native-action"
              aria-label="Abrir no app"
              title="Abrir no app"
              disabled={!query.trim()}
              className="grid size-10 shrink-0 place-items-center rounded-lg border border-border bg-background text-foreground hover:bg-muted disabled:opacity-30"
              onClick={() =>
                location.assign(buildXSearchDestination(query, true).app)
              }
            >
              <ExternalLink className="size-4" />
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
