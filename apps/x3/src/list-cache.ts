import { databaseName } from "./channel";
import { profileHandle } from "./profile-resolver";
import { ownerCandidate, classifyOwner } from "./list-identity";
import { validListImage } from "./list-image";
import { timelineUrl } from "./timeline";
import { debug, scan } from "./debug";

export type List = {
  id: string;
  name: string;
  image?: string;
  memberCount?: number;
  ownerId?: string;
  ownerHandle?: string;
  followed?: boolean;
  ownership?: "owned" | "external" | "unknown";
};

export type Member = {
  handle: string;
  name: string;
  listId: string;
  userId?: string;
  avatar?: string;
};

// ============================================================================
// 🚨 AGENT: REFATORAÇÃO CRÍTICA — QUEBRAR `list-cache.ts` 🚨
// Motivo: Mistura 3 camadas diferentes no mesmo módulo:
//   1. Persistência IndexedDB + sessão (`./list-storage.ts`)
//   2. Merge de domínio (`./list-merge.ts`)
//   3. Scraping/mutação de DOM (`./list-dom.ts`)
// ============================================================================

export function accountId() {
  return document.cookie.match(/(?:^|;\s*)twid=(?:u%3D|u=)(\d+)/)?.[1] ?? "";
}

// ============================================================================
// 🚨 AGENT: EXTRAIR `database`, `read` E `save` PARA `./list-storage.ts` 🚨
// ============================================================================
function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(databaseName("x3-lists"), 1);
    req.onupgradeneeded = () => req.result.createObjectStore("cache");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function read<T>(
  key: string,
  fallback: T,
  account = accountId(),
): Promise<T> {
  if (!account) {
    debug("indexeddb", "miss", "read:" + key, "account unavailable");
    return fallback;
  }
  const db = await database();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = db
        .transaction("cache")
        .objectStore("cache")
        .get(account + ":" + key);
      req.onsuccess = () => resolve(req.result ?? fallback);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export async function save<T>(key: string, value: T, account = accountId()) {
  if (!account) {
    debug("indexeddb", "miss", "save:" + key, "account unavailable");
    return;
  }
  const db = await database();
  try {
    if (account !== accountId()) throw Error("Conta alterada");
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("cache", "readwrite");
      tx.objectStore("cache").put(value, account + ":" + key);
      tx.oncomplete = () => {
        debug("indexeddb", "ok", "save:" + key);
        resolve();
      };
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function updateCachedValue<T>(
  key: string,
  fallback: T,
  update: (value: T) => T,
  account = accountId(),
): Promise<T> {
  if (!account || account !== accountId()) {
    throw Error("Conta indisponível ou alterada");
  }

  const db = await database();

  try {
    if (account !== accountId()) {
      throw Error("Conta alterada");
    }

    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction("cache", "readwrite");
      const store = tx.objectStore("cache");
      const storageKey = account + ":" + key;
      const request = store.get(storageKey);

      let result: T;
      let failure: unknown;

      request.onsuccess = () => {
        try {
          if (account !== accountId()) {
            throw Error("Conta alterada");
          }

          result = update(request.result ?? fallback);

          store.put(result, storageKey);
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };

      tx.oncomplete = () => resolve(result);

      tx.onabort = () =>
        reject(failure ?? tx.error ?? Error("Transação cancelada"));

      tx.onerror = () => reject(failure ?? tx.error);
    });
  } finally {
    db.close();
  }
}

export function mergeLists(previous: List[], incoming: List[]): List[] {
  const result = new Map(previous.map((list) => [list.id, list]));

  for (const list of incoming) {
    const old = result.get(list.id);

    result.set(list.id, {
      ...old,
      ...list,
      image: validListImage(list.image) ? list.image : old?.image,
      ownerHandle: list.ownerHandle ?? old?.ownerHandle,
      ownership:
        list.ownership && list.ownership !== "unknown"
          ? list.ownership
          : (old?.ownership ?? "unknown"),
      followed: list.followed ?? old?.followed,
      ownerId: list.ownerId ?? old?.ownerId,
    });
  }

  return [...result.values()];
}

// ============================================================================
// 🚨 AGENT: EXTRAIR `discover`, `visibleMembers` E `hideDiscovery` PARA `./list-dom.ts` 🚨
// ============================================================================
export function discover(): List[] {
  const heading = [...scan(document, "list-discovery", "h2")].find((e) =>
    /^(Suas Listas|Your Lists)$/i.test(e.textContent?.trim() ?? ""),
  );
  const section = heading?.closest("li");
  if (!section) {
    debug(
      "list-discovery",
      "miss",
      "heading.closest(li)",
      "owned section missing",
    );
    return [];
  }
  const result = new Map<string, List>();
  const viewer = profileHandle();
  for (const a of section.querySelectorAll<HTMLAnchorElement>(
    'a[href*="/lists/"]',
  )) {
    const id = a.pathname.match(/\/lists\/(\d+)\/?$/)?.[1];
    const row = a.closest<HTMLElement>('[role="link"]');
    if (!id || !row || a.origin !== location.origin) continue;

    const name = (
      row.querySelector(".x-middot-group > div:first-child")?.textContent ??
      a.textContent ??
      ""
    ).trim();

    if (name && name.length < 90) {
      const images = [...row.querySelectorAll("img")];
      const image = images
        .map((img) => img.currentSrc || img.src)
        .find((value) => validListImage(value));

      const ownerHandle = ownerCandidate(row.innerText);
      const ownership = classifyOwner(ownerHandle, viewer);

      result.set(id, {
        id,
        name,
        image,
        ownerHandle,
        ownership,
      });
    }
  }
  return [...result.values()];
}

export function visibleMembers(): Member[] {
  const listId = location.pathname.match(/\/lists\/(\d+)\/members\/?$/)?.[1];
  if (!listId) return [];

  const result = new Map<string, Member>();
  const cells = new Set(
    [
      'main ul > li > [role="link"]',
      'main [role="listitem"]',
      'main [role="link"]',
      'main [data-testid="UserCell"]',
      'main [data-testid="User-Name"]',
      'main [data-testid="UserName"]',
    ].flatMap((selector) => scan(document, "members-dom", selector)),
  );

  for (const cell of cells) {
    if (cell.closest('article, dialog, [role="dialog"], #x3-root')) continue;

    const links = [...cell.querySelectorAll<HTMLAnchorElement>("a[href]")];

    for (const link of links) {
      const handle = link
        .getAttribute("href")
        ?.match(/^\/([a-zA-Z0-9_]{1,15})\/?$/)?.[1];
      if (!handle || link.origin !== location.origin) continue;

      const key = handle.toLowerCase();
      const label = link.textContent?.trim().toLowerCase();

      if (label !== "@" + key) continue;

      const matching = links.filter(
        (a) =>
          a.origin === location.origin &&
          a.pathname.replace(/\/$/, "").toLowerCase() === "/" + key,
      );

      const name =
        matching
          .map((a) => a.textContent?.trim() ?? "")
          .find(
            (text) =>
              text && text.toLowerCase() !== "@" + key && text.length <= 100,
          ) ?? handle;

      const image = matching.map((a) => a.querySelector("img")).find(Boolean);

      let avatar: string | undefined;

      try {
        const url = new URL(image?.currentSrc || image?.src || "");
        if (
          url.protocol === "https:" &&
          url.hostname === "pbs.twimg.com" &&
          url.pathname.startsWith("/profile_images/")
        )
          avatar = url.href;
      } catch {}

      const member = { handle, name, listId, avatar };
      const previous = result.get(key);

      if (!previous || (!previous.avatar && avatar)) {
        result.set(key, member);
      }

      break;
    }
  }

  debug(
    "members-dom",
    result.size ? "ok" : "miss",
    "structural member extraction",
    String(result.size),
  );

  return [...result.values()];
}

export function hideDiscovery(enabled: boolean) {
  const marker = "data-x3-discovery";
  const targets = new Set<Element>();

  if (enabled) {
    if (/\/lists\/?$/.test(location.pathname)) {
      const headings = [...document.querySelectorAll("main h2")];
      const discovery = headings.filter((h) =>
        /^(Discover new Lists|Descubra novas listas)$/i.test(
          h.textContent?.trim() ?? "",
        ),
      );

      for (const heading of discovery) {
        const section = heading.closest("li");

        if (!section || section.closest("#x3-root")) continue;
        if (section.matches('main, nav, [role="main"]')) continue;
        if (section.querySelector('main, nav, [role="main"]')) continue;

        const nestedHeadings = [...section.querySelectorAll("h2")];

        if (nestedHeadings.length !== 1) continue;
        if (nestedHeadings[0] !== heading) continue;

        targets.add(section);
      }
    }

    const suggestions = document.querySelectorAll(
      '[data-who-to-follow], [aria-label="Who to follow" i], [aria-label="Quem seguir" i], [data-testid="whoToFollow"]',
    );
    for (const node of suggestions) {
      if (node.closest("#x3-root, article, nav")) continue;
      if (node.matches('main, [role="main"]')) continue;
      targets.add(node);
    }

    for (const heading of document.querySelectorAll(
      "main h2, main h3, aside h2, aside h3",
    )) {
      if (
        !/^(Who to follow|Quem seguir|Suggested for you|Sugestões para você|Sugeridos|Suggested accounts|Contas sugeridas)$/i.test(
          heading.textContent?.trim() ?? "",
        )
      )
        continue;
      if (heading.closest("#x3-root, article, nav")) continue;
      const section = heading.closest(
        'section, li, [data-testid="cellInnerDiv"]',
      );
      if (!section || section.querySelector("article, main, nav")) continue;
      if (section.querySelectorAll("h2, h3").length !== 1) continue;
      targets.add(section);
    }
  }

  document.querySelectorAll("[" + marker + "]").forEach((node) => {
    if (!targets.has(node)) node.removeAttribute(marker);
  });

  for (const target of targets) {
    if (!target.hasAttribute(marker)) {
      target.setAttribute(marker, "");
    }
  }
}

export function videoTimeline(id: string) {
  return timelineUrl(id);
}
