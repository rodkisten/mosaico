import { X_SELECTORS } from "./x-selectors";

export function resolveIntentTweetId(button: HTMLElement): string | undefined {
  const article = button.closest(X_SELECTORS.tweet);

  if (!article) return;

  const links = article.querySelectorAll<HTMLAnchorElement>(
    X_SELECTORS.tweetPermalink,
  );

  const ids = new Set<string>();

  for (const link of links) {
    if (link.closest(X_SELECTORS.tweet) !== article) {
      continue;
    }

    const id = link.pathname.match(/^\/[^/]+\/status\/(\d+)\/?$/)?.[1];

    if (id) ids.add(id);
  }

  return ids.size === 1 ? [...ids][0] : undefined;
}
