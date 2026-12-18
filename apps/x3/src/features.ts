import { postTextSelector } from "./x-layout";

const grok =
  'a[href="/i/grok"],a[href^="/i/grok/"],a[href^="/i/grok-redirect"],[data-testid="AppTabBar_Grok_Link"],[data-testid="SideNav_Grok_Link"],[data-testid="GrokDrawer"],[data-testid="grok"],[data-testid="grokButton"],[data-testid*="grok" i]:is(button,[role="button"],a),[data-testid="grokImgGen"],[data-testid="grokAction"],[aria-label*="grok" i]:is(button,[role="button"])';
const marker = "data-x3-hidden";
export function reconcileGrok(enabled: boolean) {
  if (!enabled) {
    document
      .querySelectorAll("[" + marker + "]")
      .forEach((e) => e.removeAttribute(marker));
    return;
  }
  document
    .querySelectorAll(grok + ', [role="menuitem"],[role="option"]')
    .forEach((e) => {
      if (e.closest(postTextSelector)) return;
      if (e.matches(grok) || /\bgrok\b/i.test(e.textContent ?? ""))
        e.setAttribute(marker, "");
    });
}
export function reconcileLists(enabled: boolean, open?: () => void) {
  document
    .querySelectorAll<HTMLAnchorElement>("[data-x3-lists]")
    .forEach((e) => {
      if (
        !enabled ||
        e.parentElement?.querySelector('a[href$="/lists"]:not([data-x3-lists])')
      )
        e.remove();
    });
  if (!enabled) return;
  document.querySelectorAll("nav").forEach((nav) => {
    const home = nav.querySelector<HTMLAnchorElement>('a[href="/home"]');
    const slot = nav.querySelector<HTMLAnchorElement>('a[href="/i/grok"]');
    if (!home || nav.querySelector('a[href$="/lists"],[data-x3-lists]')) return;
    const link = (slot ?? home).cloneNode(true) as HTMLAnchorElement;
    link.querySelectorAll("[id],[data-testid],[aria-current]").forEach((e) => {
      e.removeAttribute("id");
      e.removeAttribute("data-testid");
      e.removeAttribute("aria-current");
    });
    link.removeAttribute("id");
    link.removeAttribute("data-testid");
    link.removeAttribute("aria-current");
    link.removeAttribute(marker);
    link.href = "/i/lists";
    link.setAttribute("aria-label", "Lists");
    link.setAttribute("data-x3-lists", "");
    const svg = link.querySelector("svg");
    if (svg) {
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.innerHTML =
        '<path fill="currentColor" d="M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm0 2v14h14V5H5zm2 3h10v2H7zm0 4h10v2H7zm0 4h7v2H7z"/>';
    }
    const walker = document.createTreeWalker(link, NodeFilter.SHOW_TEXT);
    while (walker.nextNode())
      if (walker.currentNode.textContent?.trim())
        walker.currentNode.textContent = "Lists";
    if (open)
      link.addEventListener("click", (e) => {
        if (!e.ctrlKey && !e.metaKey && !e.shiftKey) {
          e.preventDefault();
          open();
        }
      });
    if (slot) {
      slot.after(link);
    } else {
      let item: Element = home;
      while (
        item.parentElement &&
        item.parentElement !== nav &&
        item.parentElement.children.length === 1
      )
        item = item.parentElement;
      item.after(link);
    }
  });
}

export function reconcileAds(enabled: boolean) {
  const marker = "data-x3-ad";
  const previous = new Set(document.querySelectorAll("[" + marker + "]"));
  if (!enabled) {
    previous.forEach((e) => e.removeAttribute(marker));
    return;
  }
  for (const node of document.querySelectorAll(
    '[data-testid="placementTracking"],[data-testid="promotedIndicator"],[data-testid="adBadge"]',
  )) {
    if (node.closest("#x3-root")) continue;
    const article = node.closest("article") ?? node.querySelector("article");
    if (article) {
      const target = article.closest('[data-testid="cellInnerDiv"]') ?? article;
      previous.delete(target);
      if (!target.hasAttribute(marker)) target.setAttribute(marker, "");
    }
  }
  previous.forEach((e) => e.removeAttribute(marker));
}
