export type XDestination = {
  web: string;
  app: string | null;
};

const hosts = new Set([
  "x.com",
  "www.x.com",
  "mobile.x.com",
  "twitter.com",
  "www.twitter.com",
  "mobile.twitter.com",
]);

const reserved = new Set([
  "home",
  "explore",
  "search",
  "notifications",
  "messages",
  "settings",
  "compose",
  "login",
  "logout",
  "signup",
  "intent",
  "share",
  "i",
]);

function searchDestination(query: string): XDestination {
  return buildXSearchDestination(query);
}

export function resolveXDestination(value: string): XDestination | null {
  const raw = value.trim();

  if (/^@[A-Za-z0-9_]{1,15}$/.test(raw)) {
    const name = raw.slice(1);
    return {
      web: `https://x.com/${name}`,
      app: `twitter://user?screen_name=${name}`,
    };
  }

  if (/^#[\p{L}\p{N}_]+$/u.test(raw)) {
    return searchDestination(raw);
  }

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }

  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.port ||
    !hosts.has(url.hostname)
  ) {
    return null;
  }

  const web = url.href;
  const status = url.pathname.match(
    /^\/(?:[A-Za-z0-9_]+|i\/web)\/status\/(\d+)(?:\/|$)/,
  )?.[1];

  if (status) {
    return {
      web,
      app: `twitter://status?id=${status}`,
    };
  }

  if (url.pathname === "/search") {
    const query = url.searchParams.get("q");
    return {
      web,
      app: query
        ? buildXSearchDestination(query, url.searchParams.get("f") === "live")
            .app
        : null,
    };
  }

  // Preserve list navigation through its universal web URL.
  // A native list scheme requires device verification.
  if (/^\/i\/lists\/\d+\/?$/.test(url.pathname)) {
    return { web, app: null };
  }

  const profile = url.pathname.match(/^\/([A-Za-z0-9_]{1,15})\/?$/)?.[1];

  return {
    web,
    app:
      profile && !reserved.has(profile.toLowerCase())
        ? `twitter://user?screen_name=${profile}`
        : null,
  };
}

export function buildXSearchDestination(
  query: string,
  latest = false,
): { web: string; app: string } {
  const encoded = encodeURIComponent(query);
  const suffix = latest ? "&f=live" : "";

  return {
    web: `https://x.com/search?q=${encoded}${suffix}`,
    app: `twitter://search?query=${encoded}${suffix}`,
  };
}
