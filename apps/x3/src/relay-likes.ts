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
