import { useEffect, useState } from 'react';
declare function GM_getValue(key: string, fallback: boolean): boolean;
export const defaults = {
  'quick-repost': false,
  grok: true,
  search: true,
  lists: true,
  discovery: true,
  manager: true,
  'auto-sync': true,
  capture: true,
  timeline: true,
  copy: true,
  'quick-add': true,
  'recent-add': true,
} as const;
export type Setting = keyof typeof defaults;
export type Settings = Record<Setting, boolean>;
function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('x3-settings', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('preferences');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(Error('Banco de configurações bloqueado'));
  });
}
async function transaction<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('preferences', mode);
      const req = run(tx.objectStore('preferences'));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error ?? Error('Transação cancelada'));
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
export async function loadSettings(): Promise<Settings> {
  const old = await transaction<Settings | undefined>('readonly', (s) => s.get('v1'));
  const next = { ...defaults } as Settings;
  for (const key of Object.keys(defaults) as Setting[]) {
    next[key] =
      typeof old?.[key] === 'boolean'
        ? old[key]
        : typeof GM_getValue === 'function'
          ? GM_getValue(key, defaults[key])
          : defaults[key];
  }
  await transaction('readwrite', (s) => s.put(next, 'v1'));
  return next;
}
let queue = Promise.resolve();
export function useSettings(initial: Settings) {
  const [settings, setSettings] = useState(initial);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    queue = queue
      .catch(() => {})
      .then(async () => {
        await transaction('readwrite', (s) => s.put(settings, 'v1'));
        if (active) setError('');
      })
      .catch((e) => {
        if (active) setError(String(e));
      });
    return () => {
      active = false;
    };
  }, [settings]);
  function bind(key: Setting): [boolean, (value: boolean) => void] {
    return [settings[key], (value) => setSettings((old) => ({ ...old, [key]: value }))];
  }
  return { bind, error };
}
