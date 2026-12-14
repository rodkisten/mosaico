const reserved =
  /^(home|explore|search|i|messages|notifications|settings|lists|compose|login|signup|bookmarks|premium|communities|jobs)$/i;
export const postTextSelector = '[data-testid="tweetText"], article div[dir="auto"][lang]';

export function postTargets(root: Document = document) {
  const rebuilt = root.documentElement.hasAttribute('data-app-version');
  const targets: { target: Element; handle: string }[] = [];
  for (const post of root.querySelectorAll(
    rebuilt ? 'main article' : 'article[data-testid="tweet"]',
  )) {
    if (post.parentElement?.closest('article')) continue;
    const quote = (element: Element) => element.closest('[role="link"][data-href*="/status/"]');
    const author = post.querySelector('[data-testid="User-Name"]');
    const anchors = rebuilt
      ? [...post.querySelectorAll('[data-anchor-to-hovered-child]')]
      : author
        ? [author]
        : [];
    for (const anchor of anchors) {
      if (quote(anchor) || anchor.closest('article') !== post) continue;
      const link = anchor.querySelector<HTMLAnchorElement>('a[href]');
      const handle = link?.getAttribute('href')?.match(/^\/([a-zA-Z0-9_]{1,15})\/?$/)?.[1];
      if (!handle || reserved.test(handle)) continue;
      if (
        rebuilt &&
        ![...anchor.querySelectorAll('span[dir="ltr"]')].some(
          (node) => node.textContent?.trim().toLowerCase() === '@' + handle.toLowerCase(),
        )
      )
        continue;
      const target = rebuilt ? anchor.parentElement : post.querySelector('[role="group"]');
      if (target && post.contains(target)) targets.push({ target, handle });
      break;
    }
  }
  return targets;
}
