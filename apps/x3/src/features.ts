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
const navigationSelector =
  'nav, [role="navigation"], [data-testid="BottomBar"], [data-testid="AppTabBar"]';

const mobileNavigationSelector =
  '[data-testid="BottomBar"], [data-testid="AppTabBar"]';

const homeSelector =
  'a[href="/home"], a[data-testid="AppTabBar_Home_Link"], a[data-testid="SideNav_Home_Link"]';

const searchSelector =
  'a[href="/explore"], a[href="/search"], a[data-testid="AppTabBar_Explore_Link"]';

const nativeListsSelector = 'a[href$="/lists"]:not([data-x3-lists])';

const listsMarker = "[data-x3-lists]";

const listIcon =
  '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>';

function navigationItem(anchor: HTMLElement, navigation: Element): HTMLElement {
  let item = anchor;

  while (
    item.parentElement &&
    item.parentElement !== navigation &&
    item.parentElement.children.length === 1
  ) {
    item = item.parentElement;
  }

  return item;
}

function isMobileNavigation(navigation: Element) {
  return Boolean(
    navigation.closest(mobileNavigationSelector) ||
    navigation.querySelector('[data-testid^="AppTabBar_"]'),
  );
}

function createListsLink(template: HTMLAnchorElement, open?: () => void) {
  const link = template.cloneNode(true) as HTMLAnchorElement;

  for (const element of [link, ...link.querySelectorAll("*")]) {
    for (const attribute of [
      "id",
      "data-testid",
      "aria-current",
      "aria-selected",
      "aria-hidden",
      "data-x3-hidden",
      "data-x3-discovery",
      "hidden",
    ]) {
      element.removeAttribute(attribute);
    }
  }

  link.href = "/i/lists";
  link.setAttribute("aria-label", "Listas");
  link.setAttribute("title", "Listas");
  link.setAttribute("data-x3-lists", "");
  link.removeAttribute("tabindex");

  const svg = link.querySelector("svg");

  if (svg) {
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.innerHTML = listIcon;
  }

  const walker = document.createTreeWalker(link, NodeFilter.SHOW_TEXT);

  while (walker.nextNode()) {
    if (walker.currentNode.textContent?.trim()) {
      walker.currentNode.textContent = "Listas";
    }
  }

  if (open) {
    link.addEventListener("click", (event) => {
      if (
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      open();
    });
  }

  return link;
}

export function reconcileLists(enabled: boolean, open?: () => void) {
  if (!enabled) {
    document
      .querySelectorAll(listsMarker)
      .forEach((element) => element.remove());
    return;
  }

  const candidates = Array.from(
    document.querySelectorAll(navigationSelector),
  ).filter(
    (element) =>
      !element.closest("#x3-root, article") &&
      element.querySelector(homeSelector),
  );

  const navigations = candidates.filter(
    (element) =>
      !candidates.some((other) => other !== element && element.contains(other)),
  );

  for (const link of document.querySelectorAll(listsMarker)) {
    if (!navigations.some((navigation) => navigation.contains(link))) {
      link.remove();
    }
  }

  for (const navigation of navigations) {
    const mobile = isMobileNavigation(navigation);

    const home = navigation.querySelector<HTMLAnchorElement>(homeSelector);

    if (!home) continue;

    const search = navigation.querySelector<HTMLAnchorElement>(searchSelector);

    const nativeLists =
      navigation.querySelector<HTMLAnchorElement>(nativeListsSelector);

    const existing = Array.from(
      navigation.querySelectorAll<HTMLAnchorElement>(listsMarker),
    );

    if (nativeLists) {
      existing.forEach((link) => link.remove());
      continue;
    }

    const anchor = mobile ? (search ?? home) : home;
    const item = navigationItem(anchor, navigation);

    const link = existing.shift() ?? createListsLink(anchor, open);

    existing.forEach((duplicate) => duplicate.remove());

    if (
      link.parentElement !== item.parentElement ||
      item.nextElementSibling !== link
    ) {
      item.after(link);
    }
  }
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
