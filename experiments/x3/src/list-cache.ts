import { timelineUrl } from './timeline';
import { debug, scan } from './debug';
export type List = { id: string; name: string };
export type Member = {
  handle: string;
  name: string;
  listId: string;
  userId?: string;
  avatar?: string;
};
export function accountId() {
  return document.cookie.match(/(?:^|;\s*)twid=(?:u%3D|u=)(\d+)/)?.[1] ?? '';
}
function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('x3-lists', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('cache');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function read<T>(key: string, fallback: T, account = accountId()): Promise<T> {
  if (!account) {
    debug('indexeddb', 'miss', 'read:' + key, 'account unavailable');
    return fallback;
  }
  const db = await database();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = db
        .transaction('cache')
        .objectStore('cache')
        .get(account + ':' + key);
      req.onsuccess = () => resolve(req.result ?? fallback);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}
export async function save<T>(key: string, value: T, account = accountId()) {
  if (!account) {
    debug('indexeddb', 'miss', 'save:' + key, 'account unavailable');
    return;
  }
  const db = await database();
  try {
    if (account !== accountId()) throw Error('Conta alterada');
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('cache', 'readwrite');
      tx.objectStore('cache').put(value, account + ':' + key);
      tx.oncomplete = () => {
        debug('indexeddb', 'ok', 'save:' + key);
        resolve();
      };
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
export function discover(): List[] {
  const heading = [...scan(document, 'list-discovery', 'h2')].find((e) =>
    /^(Suas Listas|Your Lists)$/i.test(e.textContent?.trim() ?? ''),
  );
  const section = heading?.closest('li');
  if (!section) {
    debug('list-discovery', 'miss', 'heading.closest(li)', 'owned section missing');
    return [];
  }
  const result = new Map<string, List>();
  for (const a of section.querySelectorAll<HTMLAnchorElement>('a[href*="/lists/"]')) {
    const id = a.pathname.match(/\/lists\/(\d+)\/?$/)?.[1];
    const row = a.closest('[role="link"][data-href]');
    const name = (
      row?.querySelector('.x-middot-group > div:first-child')?.textContent ??
      a.textContent ??
      ''
    ).trim();
    if (id && name && name.length < 90) result.set(id, { id, name });
  }
  return [...result.values()];
}
export function visibleMembers(): Member[] {
  const listId = location.pathname.match(/\/lists\/(\d+)\/members\/?$/)?.[1];
  if (!listId) return [];
  const result = new Map<string, Member>();
  const cells = [
    ...new Set(
      [
        'main [role="listitem"]',
        'main [role="link"]',
        '[data-testid="UserCell"]',
        '[data-testid="primaryColumn"] [data-testid="User-Name"]',
        '[data-testid="primaryColumn"] [data-testid="UserName"]',
      ].flatMap((selector) => scan(document, 'members-dom', selector)),
    ),
  ];
  for (const cell of cells) {
    if (cell.closest('article, [role="dialog"]')) continue;
    for (const link of cell.querySelectorAll<HTMLAnchorElement>('a[href]')) {
      const handle = link.getAttribute('href')?.match(/^\/([a-zA-Z0-9_]{1,15})\/?$/)?.[1];
      if (!handle) continue;
      const labels = [...link.querySelectorAll('span, div')];
      if (
        !labels.some(
          (node) => node.textContent?.trim().toLowerCase() === '@' + handle.toLowerCase(),
        )
      )
        continue;
      result.set(handle.toLowerCase(), { handle, name: handle, listId });
      break;
    }
  }
  debug('members-dom', result.size ? 'ok' : 'miss', 'extract @handle', String(result.size));
  return [...result.values()];
}
export function hideDiscovery(enabled: boolean) {
  const marker = 'data-x3-discovery';

  const headings = [...document.querySelectorAll('main h2')];
  const discovery = headings.filter((h) =>
    /^(Discover new Lists|Descubra novas listas)$/i.test(h.textContent?.trim() ?? ''),
  );

  const targets = new Set<Element>();

  if (enabled && /\/lists\/?$/.test(location.pathname)) {
    for (const heading of discovery) {
      const section = heading.closest('li');

      if (!section || section.closest('#x3-root')) continue;
      if (section.matches('main, nav, [role="main"]')) continue;
      if (section.querySelector('main, nav, [role="main"]')) continue;

      const nestedHeadings = [...section.querySelectorAll('h2')];

      if (nestedHeadings.length !== 1) continue;
      if (nestedHeadings[0] !== heading) continue;

      targets.add(section);
    }
  }

  document.querySelectorAll('[' + marker + ']').forEach((node) => {
    if (!targets.has(node)) node.removeAttribute(marker);
  });

  for (const target of targets) {
    if (!target.hasAttribute(marker)) {
      target.setAttribute(marker, '');
    }
  }
}
export function videoTimeline(id: string) {
  return timelineUrl(id);
}
