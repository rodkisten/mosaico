import { useCallback, useEffect, useState } from 'react';

declare function GM_getValue(key: string, fallback: boolean): boolean;

export const defaults = {
  'quick-repost': true,
  ads: true,
  grok: true,
  'hide-spaces': true,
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
  'profile-lists': true,
  'profile-list-native': false,
} as const;

export type Setting = keyof typeof defaults;
export type Settings = Record<Setting, boolean>;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('x3-settings', 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains('preferences')) {
        req.result.createObjectStore('preferences');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Banco de configurações bloqueado'));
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
      let result: T;

      req.onsuccess = () => {
        result = req.result;
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error ?? new Error('Transação cancelada'));
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function loadSettings(): Promise<Settings> {
  const old = await transaction<Partial<Settings> | undefined>('readonly', (s) => s.get('v1'));
  const next = { ...defaults } as Settings;
  let dirty = !old;

  for (const key of Object.keys(defaults) as Setting[]) {
    if (typeof old?.[key] === 'boolean') {
      next[key] = old[key];
    } else {
      dirty = true;
      next[key] =
        typeof GM_getValue === 'function' ? GM_getValue(key, defaults[key]) : defaults[key];
    }
  }

  if (dirty) {
    await transaction('readwrite', (s) => s.put(next, 'v1'));
  }

  return next;
}

let queue = Promise.resolve();

export function useSettings(initial: Settings) {
  const [settings, setSettings] = useState(initial);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const channel =
      typeof BroadcastChannel === 'function' ? new BroadcastChannel('x3-settings') : null;
    if (channel)
      channel.onmessage = () => {
        void loadSettings()
          .then(setSettings)
          .catch(() => {});
      };
    return () => channel?.close();
  }, []);

  const bind = useCallback(
    (key: Setting): [boolean, (value: boolean) => void] => [
      settings[key],
      (value) => {
        setSettings((old) => ({ ...old, [key]: value }));
        setSaving(true);
        queue = queue
          .catch(() => {})
          .then(async () => {
            const db = await open();
            try {
              await new Promise<void>((resolve, reject) => {
                const tx = db.transaction('preferences', 'readwrite');
                const store = tx.objectStore('preferences');
                const req = store.get('v1');
                req.onsuccess = () => store.put({ ...defaults, ...req.result, [key]: value }, 'v1');
                tx.oncomplete = () => resolve();
                tx.onabort = () => reject(tx.error ?? Error('Transação cancelada'));
                tx.onerror = () => reject(tx.error);
              });
              setError('');
              if (typeof BroadcastChannel === 'function') {
                const channel = new BroadcastChannel('x3-settings');
                channel.postMessage('updated');
                channel.close();
              }
            } finally {
              db.close();
            }
          })
          .catch((e) => setError(String(e)))
          .finally(() => setSaving(false));
      },
    ],
    [settings],
  );

  return { settings, bind, error, saving };
}
