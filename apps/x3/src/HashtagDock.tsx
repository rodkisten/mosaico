import { DockComposer } from "./DockComposer";
import { useEffect, useState, useRef } from "react";
import { accountId } from "./list-cache";
import { navigateNative } from "./native-navigation";
import { tokenize } from "../../../packages/x-query/src/index.js";
import { replaceTokenRange, removeTokenRange } from "../../../packages/shared-ui/src/query/token-style";

const selector = 'a[href*="/hashtag/"], a[href*="/search?q="]';
function hashtag(anchor: HTMLAnchorElement) {
  const text = anchor.textContent?.trim() ?? "";
  return /^#[\p{L}\p{N}_]+$/u.test(text) ? text : "";
}
function tokens(value: string) {
  try { return tokenize(value); } catch { return []; }
}
function matching(value: string, tag: string) {
  return tokens(value).find(t => t.value.replace(/^-/, "").toLowerCase() === tag.toLowerCase());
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
  const key = "x3.hashtag-query.v1:" + account;
  useEffect(() => {
    const timer = setInterval(() => setAccount(accountId()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    setOpen(false); setTag(""); setAnchor(null);
    try { setQuery(account ? localStorage.getItem(key) ?? "" : ""); }
    catch { setQuery(""); }
    setLoaded(account);
  }, [account, key]);
  const ready = enabled && !!account && loaded === account;
  function change(next: string) {
    if (!ready || accountId() !== account) return;
    try { if (next) localStorage.setItem(key, next); else localStorage.removeItem(key); }
    catch { /* Keep current session usable. */ }
    setQuery(next);
  }
  useEffect(() => {
    if (!ready) return;
    const click = (event: MouseEvent) => {
      if (accountId() !== account || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
      const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>(selector) : null;
      const term = anchor && hashtag(anchor);
      if (!term || !anchor?.closest("article")) return;
      event.preventDefault(); event.stopPropagation();
      setTag(term); setAnchor(anchor);
    };
    document.addEventListener("click", click, true);
    return () => document.removeEventListener("click", click, true);
  }, [ready, account]);
  useEffect(() => {
    if (!ready) return;
    const paint = () => {
      for (const anchor of document.querySelectorAll<HTMLAnchorElement>(selector)) {
        const term = hashtag(anchor);
        const token = term && matching(query, term);
        if (token) anchor.dataset.x3QueryTag = token.value.startsWith("-") ? "exclude" : "include";
        else delete anchor.dataset.x3QueryTag;
      }
    };
    let frame = 0;
    const observer = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; paint(); });
    });
    paint(); observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect(); cancelAnimationFrame(frame);
      document.querySelectorAll<HTMLElement>("[data-x3-query-tag]").forEach(el => delete el.dataset.x3QueryTag);
    };
  }, [ready, query]);
  useEffect(() => {
    if (!ready || !anchor) return;
    const place = () => {
      if (!anchor.isConnected) { setAnchor(null); return; }
      const rect = anchor.getBoundingClientRect();
      const width = menu.current?.offsetWidth ?? 280;
      const height = menu.current?.offsetHeight ?? 240;
      setPosition({
        left: Math.max(8, Math.min(rect.left, innerWidth - width - 8)),
        top: Math.max(8, Math.min(rect.bottom + 6, innerHeight - height - 8)),
      });
    };
    const outside = (e: PointerEvent) => {
      if (e.target instanceof Node && !menu.current?.contains(e.target) && !anchor.contains(e.target)) setAnchor(null);
    };
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") { setAnchor(null); anchor.focus(); } };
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
    change(selected ? replaceTokenRange(query, selected, next) : [query.trim(), next].filter(Boolean).join(" "));
  }
  return (
    <aside className="fixed bottom-20 left-3 z-[9999] max-w-[calc(100vw-1.5rem)] rounded-2xl border border-current/20 p-2 shadow-xl" style={{background:"var(--x3-bg)",color:"var(--x3-fg)"}}>
      <style>{'[data-x3-query-tag="include"]{background:#10b98133!important;border-radius:4px}[data-x3-query-tag="exclude"]{background:#ef444433!important;border-radius:4px}'}</style>
      <button type="button" aria-expanded={open} className="px-3 py-2" onClick={() => setOpen(!open)}># Query · {tokens(query).length} {open ? "▾" : "▴"}</button>
        {anchor && <div ref={menu} role="dialog" aria-label={"Opções de " + tag} className="fixed z-[10000] grid w-72 max-w-[calc(100vw-16px)] gap-2 rounded-xl border border-current/20 p-3 shadow-xl" style={{...position,background:"var(--x3-bg)",color:"var(--x3-fg)"}}>
          <strong>{tag}</strong>
          <button aria-pressed={!!selected && !selected.value.startsWith("-")} onClick={() => condition(false)}>+ Incluir</button>
          <button aria-pressed={!!selected?.value.startsWith("-")} onClick={() => condition(true)}>− Excluir dos resultados</button>
          <button disabled={!selected} onClick={() => selected && change(removeTokenRange(query, selected))}>Remover da query</button>
          <button disabled={!query.trim()} onClick={() => { setAnchor(null); void navigateNative("/search?" + new URLSearchParams({q:query,f:"live"})); }}>Pesquisar query</button>
          <button disabled={!query.trim()} onClick={() => location.assign("twitter://search?" + new URLSearchParams({query,f:"live"}))}>Abrir no app</button>
          <button onClick={() => { change(""); setAnchor(null); }}>Limpar storage e query</button>
          <button onClick={() => { setAnchor(null); setOpen(true); }}>Editar query completa</button>
        </div>}
      {open && <div className="grid w-80 max-w-full gap-2 p-2">
        <DockComposer value={query} onChange={change} />
        <div className="flex flex-wrap gap-2">
          <button disabled={!query.trim()} onClick={() => void navigateNative("/search?" + new URLSearchParams({q:query,f:"live"}))}>Pesquisar</button>
          <button disabled={!query.trim()} onClick={() => location.assign("twitter://search?" + new URLSearchParams({query,f:"live"}))}>Abrir no app</button>
          <button onClick={() => { change(""); setTag(""); }}>Limpar storage</button>
        </div>
      </div>}
    </aside>
  );
}
