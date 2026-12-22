import { useEffect, useState } from "react";
import { accountId } from "./list-cache";
import { navigateNative } from "./native-navigation";
import { tokenize } from "../../../packages/x-query/src/index.js";
import { queryTokenColor, replaceTokenRange, removeTokenRange } from "../../../packages/shared-ui/src/query/token-style";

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
  const key = "x3.hashtag-query.v1:" + account;
  useEffect(() => {
    const timer = setInterval(() => setAccount(accountId()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    setOpen(false); setTag("");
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
      setTag(term); setOpen(true);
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
      {open && <div className="grid w-80 max-w-full gap-2 p-2">
        {tag && <div className="grid gap-1 rounded-xl border border-current/20 p-2">
          <strong>{tag}</strong>
          <button aria-pressed={!!selected && !selected.value.startsWith("-")} onClick={() => condition(false)}>+ Incluir</button>
          <button aria-pressed={!!selected?.value.startsWith("-")} onClick={() => condition(true)}>− Excluir dos resultados</button>
          <button disabled={!selected} onClick={() => selected && change(removeTokenRange(query, selected))}>Remover da query</button>
        </div>}
        <div className="flex flex-wrap gap-1">{tokens(query).map(t => <button key={t.start} className={"rounded border border-current/20 px-2 py-1 " + queryTokenColor(t.value)} onClick={() => { const term = t.value.replace(/^-/, ""); if (term.startsWith("#")) setTag(term); }}>{t.value}</button>)}</div>
        <textarea aria-label="Query" className="w-full rounded border border-current/20 bg-transparent p-2 text-base" value={query} onChange={e => change(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          <button disabled={!query.trim()} onClick={() => void navigateNative("/search?" + new URLSearchParams({q:query,f:"live"}))}>Pesquisar</button>
          <button disabled={!query.trim()} onClick={() => location.assign("twitter://search?" + new URLSearchParams({query,f:"live"}))}>Abrir no app</button>
          <button onClick={() => { change(""); setTag(""); }}>Limpar storage</button>
        </div>
      </div>}
    </aside>
  );
}
