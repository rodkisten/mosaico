import { X_SELECTORS } from "./x-selectors";

const reserved =
  /^(home|explore|search|i|messages|notifications|settings|lists|compose|login|signup|bookmarks|premium|communities|jobs)$/i;
export const postTextSelector = X_SELECTORS.postText;

export function postTargets(root: Document = document) {
  const targets: { target: Element; handle: string }[] = [];
  for (const post of root.querySelectorAll(X_SELECTORS.tweet)) {
    if (post.closest(X_SELECTORS.quoteFrame)) continue;
    const own = (node: Element) =>
      node.closest(X_SELECTORS.tweet) === post &&
      !node.closest(X_SELECTORS.quoteFrame);
    const authors = [
      ...post.querySelectorAll(
        '[data-testid="User-Name"], [data-post-avatar], [data-anchor-to-hovered-child]',
      ),
    ].filter(own);
    for (const author of authors) {
      const links = [
        ...(author.matches("a[href]") ? [author] : []),
        ...author.querySelectorAll("a[href]"),
        ...(author.closest("a[href]") ? [author.closest("a[href]")!] : []),
      ];
      const handles = [
        ...new Set(
          links
            .filter(own)
            .map(
              (link) =>
                link
                  .getAttribute("href")
                  ?.match(/^\/([a-zA-Z0-9_]{1,15})\/?$/)?.[1],
            )
            .filter((handle): handle is string =>
              Boolean(handle && !reserved.test(handle)),
            ),
        ),
      ];
      if (handles.length !== 1) continue;
      const handle = handles[0];
      const target = [
        ...post.querySelectorAll(
          '[role="group"], [data-engagement-action="reply"]',
        ),
      ]
        .filter(own)
        .find(
          (node) =>
            node.matches('[role="group"]') &&
            node.querySelector(
              '[data-engagement-action="reply"], [data-testid="reply"]',
            ),
        );
      const anchor =
        target ??
        author.closest("a[href]")?.parentElement ??
        author.parentElement;
      if (
        !anchor ||
        !own(anchor) ||
        anchor.closest('a, button, [role="button"]')
      )
        continue;
      targets.push({ target: anchor, handle });
      break;
    }
  }
  return targets;
}
