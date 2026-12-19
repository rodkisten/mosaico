export type RelayLike = {
  id: string;
  url: string;
};

export function collectVisibleLikes(root: ParentNode = document): RelayLike[] {
  const tweets = new Map<string, RelayLike>();

  for (const article of root.querySelectorAll('article[data-testid="tweet"]')) {
    const link = article
      .querySelector("time")
      ?.closest<HTMLAnchorElement>("a[href]");

    if (!link) continue;

    const url = new URL(link.href, location.origin);
    const match = url.pathname.match(/^\/([A-Za-z0-9_]+)\/status\/(\d+)\/?$/);

    if (url.origin !== location.origin || !match) {
      continue;
    }

    tweets.set(match[2], {
      id: match[2],
      url: "https://x.com" + url.pathname,
    });
  }

  return [...tweets.values()];
}

export function isLikesTimeline() {
  return /^\/[A-Za-z0-9_]+\/likes\/?$/.test(location.pathname);
}

export function splitLikes(rows: RelayLike[], size = 25): RelayLike[][] {
  const batches: RelayLike[][] = [];

  for (let index = 0; index < rows.length; index += size) {
    batches.push(rows.slice(index, index + size));
  }

  return batches;
}

export function ownLikesPath(): string | undefined {
  const profile = document.querySelector<HTMLAnchorElement>(
    'a[data-testid="AppTabBar_Profile_Link"]',
  );

  if (!profile) return undefined;

  const url = new URL(profile.href, location.origin);

  if (url.origin !== location.origin) {
    return undefined;
  }

  const match = url.pathname.match(/^\/([A-Za-z0-9_]{1,15})\/?$/);

  return match ? `/${match[1]}/likes` : undefined;
}

export function isPersonalLikesRoute(
  pathname: string,
  selectedTab = "",
): boolean {
  const path = pathname.replace(/\/$/, "").toLowerCase();

  if (/^\/i\/(?:likes|history\/likes|bookmarks\/likes)$/.test(path)) {
    return true;
  }

  return (
    /^\/i\/(?:history|bookmarks)$/.test(path) &&
    /^(?:curtidas|likes|liked posts|me gusta)$/i.test(selectedTab.trim())
  );
}

export function isOwnLikesTimeline() {
  const tabs = document.querySelectorAll(
    '[role="tab"][aria-selected="true"], a[aria-current="page"]',
  );
  const selected = [...tabs]
    .map((tab) => tab.textContent?.trim() ?? "")
    .find((label) => /^(?:curtidas|likes|liked posts|me gusta)$/i.test(label));

  if (isPersonalLikesRoute(location.pathname, selected)) return true;

  const path = ownLikesPath();

  return Boolean(
    path &&
    location.pathname.replace(/\/$/, "").toLowerCase() === path.toLowerCase(),
  );
}
