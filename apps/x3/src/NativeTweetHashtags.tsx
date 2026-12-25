import { useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { TweetHashtags } from "../../../packages/shared-ui/src/tweet/tweet-hashtags";
import { resolveXDestination } from "../../../packages/shared-ui/src/navigation/x-destination";
import { observeDom } from "./dom-scheduler";
import { nativeHashtag } from "./native-hashtag-identity";
import { X_SELECTORS } from "./x-selectors";

const hiddenAttribute = "data-x3-native-hashtag";
const portalSelector = '[data-x3-portal="tweet-hashtags"]';

type HashtagLink = {
  anchor: HTMLAnchorElement;
  hashtag: string;
};

type Surface = {
  host: HTMLElement;
  root: Root;
  links: HashtagLink[];
  signature: string;
};

function collectLinks(text: HTMLElement): HashtagLink[] {
  return Array.from(
    text.querySelectorAll<HTMLAnchorElement>("a[href]"),
  ).flatMap((anchor) => {
    const hashtag = nativeHashtag(anchor.textContent ?? "", anchor.href);

    return hashtag ? [{ anchor, hashtag }] : [];
  });
}

function uniqueHashtags(links: HashtagLink[]): string[] {
  const unique = new Map<string, string>();

  for (const { hashtag } of links) {
    const key = hashtag.normalize("NFKC").toLowerCase();

    if (!unique.has(key)) unique.set(key, hashtag);
  }

  return [...unique.values()];
}

function restoreLinks(links: HashtagLink[]) {
  for (const { anchor } of links) {
    anchor.removeAttribute(hiddenAttribute);
  }
}

function renderHashtag(hashtag: string) {
  const destination = resolveXDestination(hashtag);

  if (!destination) return hashtag;

  return (
    <a
      href={destination.web}
      target="_blank"
      rel="noopener noreferrer"
      className="text-sky-500 no-underline hover:underline focus-visible:outline-2"
      onClick={(event) => event.stopPropagation()}
    >
      {hashtag}
    </a>
  );
}

function renderSurface(surface: Surface, hashtags: string[]) {
  surface.root.render(
    <TweetHashtags
      hashtags={hashtags}
      density="compact"
      renderHashtag={renderHashtag}
    />,
  );
}

function createSurface(text: HTMLElement): Surface {
  const host = document.createElement("div");

  host.dataset.x3Portal = "tweet-hashtags";
  host.dataset.x3App = "";
  host.className = "mt-1 min-w-0";

  text.after(host);

  return {
    host,
    root: createRoot(host),
    links: [],
    signature: "",
  };
}

function disposeSurface(surface: Surface) {
  restoreLinks(surface.links);
  surface.host.remove();
  queueMicrotask(() => surface.root.unmount());
}

function eligible(text: HTMLElement): boolean {
  return Boolean(
    text.closest(X_SELECTORS.tweet) &&
    !text.closest(X_SELECTORS.quoteFrame) &&
    !text.closest("#x3-root,[data-x3-app]"),
  );
}

function reconcileSurface(
  text: HTMLElement,
  surfaces: Map<HTMLElement, Surface>,
) {
  const links = collectLinks(text);
  let surface = surfaces.get(text);

  if (!links.length) {
    if (surface) {
      disposeSurface(surface);
      surfaces.delete(text);
    }
    return;
  }

  if (
    surface &&
    (!surface.host.isConnected || text.nextElementSibling !== surface.host)
  ) {
    disposeSurface(surface);
    surfaces.delete(text);
    surface = undefined;
  }

  if (!surface) {
    surface = createSurface(text);
    surfaces.set(text, surface);
  }

  const hashtags = uniqueHashtags(links);
  const signature = JSON.stringify(hashtags);

  restoreLinks(surface.links);
  surface.links = links;

  for (const { anchor } of links) {
    anchor.setAttribute(hiddenAttribute, "");
  }

  if (signature !== surface.signature) {
    surface.signature = signature;
    renderSurface(surface, hashtags);
  }
}

function installNativeHashtags() {
  const surfaces = new Map<HTMLElement, Surface>();
  const style = document.createElement("style");

  // External X DOM integration, not component styling.
  style.textContent = `
    [data-x3-native-hashtag] {
      display: none !important;
    }
  `;

  document.head.append(style);

  const reconcile = () => {
    for (const [text, surface] of surfaces) {
      if (!text.isConnected || !eligible(text)) {
        disposeSurface(surface);
        surfaces.delete(text);
      }
    }

    for (const text of document.querySelectorAll<HTMLElement>(
      X_SELECTORS.postText,
    )) {
      if (eligible(text)) {
        reconcileSurface(text, surfaces);
      }
    }
  };

  const unsubscribe = observeDom(
    reconcile,
    true,
    X_SELECTORS.postText + "," + portalSelector,
  );

  reconcile();

  return () => {
    unsubscribe();
    style.remove();

    for (const surface of surfaces.values()) {
      disposeSurface(surface);
    }

    surfaces.clear();
  };
}

export function NativeTweetHashtags({ enabled }: { enabled: boolean }) {
  useEffect(() => {
    if (enabled) return installNativeHashtags();
  }, [enabled]);

  return null;
}
