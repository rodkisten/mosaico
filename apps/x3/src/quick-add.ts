import { X_SELECTORS } from "./x-selectors";
import { scan } from "./debug";
import { postTargets } from "./x-layout";
export function quickAddTargets() {
  const targets: { target: Element; handle: string }[] = [];
  const reserved =
    /^(home|explore|search|i|messages|notifications|settings|lists|compose|login|signup|bookmarks|premium|communities|jobs)$/i;
  function mount(target: Element, handle: string) {
    if (/^[a-zA-Z0-9_]{1,15}$/.test(handle) && !reserved.test(handle))
      targets.push({ target, handle });
  }
  const profile = location.pathname.match(
    /^\/([a-zA-Z0-9_]{1,15})(?:\/(?:media|with_replies|highlights|reposts|likes|articles))?\/?$/,
  )?.[1];
  if (profile && !reserved.test(profile)) {
    const selectors = [
      `a[href="/${profile}/following" i]`,
      `a[href="/${profile}/following/" i]`,
      '[data-testid="primaryColumn"] [data-testid="UserName"]',
      '[data-testid="primaryColumn"] [data-testid="userActions"]',
      '[data-testid="primaryColumn"] [data-testid$="-unfollow"]',
      '[data-testid="primaryColumn"] [data-testid$="-follow"]',
      '[data-testid="primaryColumn"] [data-testid="UserDescription"]',
      'main button[aria-label^="Following"]',
      'main button[aria-label^="Seguindo"]',
      'main button[aria-label^="Follow "]',
      'main button[aria-label^="Seguir "]',
      "main header[data-page-header]",
    ];
    for (const selector of selectors) {
      const anchor = scan(document, "profile-add", selector).find(
        (e) =>
          !e.closest(
            'article, [role="article"], [data-testid="UserCell"], [role="dialog"]',
          ),
      );
      if (!anchor) continue;
      const target = anchor.matches(
        '[data-testid="UserName"], [data-testid="UserDescription"]',
      )
        ? anchor
        : anchor.parentElement;
      if (target) {
        mount(target, profile);
        break;
      }
    }
  }
  for (const cell of document.querySelectorAll(X_SELECTORS.userCell)) {
    const link = cell.querySelector<HTMLAnchorElement>('a[href^="/"]');
    const handle = link?.pathname.match(/^\/([a-zA-Z0-9_]{1,15})\/?$/)?.[1];
    if (handle) mount(cell, handle);
  }
  for (const { target, handle } of postTargets()) mount(target, handle);
  return targets;
}
