export function nativeHashtag(label: string, href: string): string | null {
  const hashtag = label.trim();

  if (!/^#[\p{L}\p{M}\p{N}_]+$/u.test(hashtag)) {
    return null;
  }

  try {
    const url = new URL(href, "https://x.com");

    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      ![
        "x.com",
        "www.x.com",
        "twitter.com",
        "www.twitter.com",
        "mobile.twitter.com",
      ].includes(url.hostname)
    ) {
      return null;
    }

    const target =
      url.pathname === "/search"
        ? url.searchParams.get("q")
        : url.pathname.startsWith("/hashtag/")
          ? "#" + decodeURIComponent(url.pathname.slice("/hashtag/".length))
          : null;

    if (!target) return null;

    const normalize = (value: string) => value.normalize("NFKC").toLowerCase();

    return normalize(target) === normalize(hashtag) ? hashtag : null;
  } catch {
    return null;
  }
}
