import { storageKey } from "./channel";
import { databaseName } from "./channel";
import {
  mergeSettings,
  normalizeSettings,
  normalizeSettingsPatch,
} from "./settings-snapshot";
import { useCallback, useEffect, useState } from "react";

declare function GM_getValue(key: string, fallback: boolean): boolean;

export const defaults = {
  "quick-repost": true,
  ads: true,
  grok: true,
  "hide-spaces": true,
  search: true,
  lists: true,
  discovery: true,
  manager: true,
  "auto-sync": true,
  capture: true,
  timeline: true,
  copy: true,
  "quick-add": true,
  "recent-add": true,
  "profile-lists": true,
  "profile-list-native": false,
} as const;

export type Setting = keyof typeof defaults;
export type Settings = Record<Setting, boolean>;

const cacheKey = "x3:settings-cache:v1";

const pendingKey = "x3:settings-pending:v1";

function readLocal(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(storageKey(key)) ?? "null");
  } catch {
    return null;
  }
}

function writeLocal(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(storageKey(key), JSON.stringify(value));

    return true;
  } catch {
    return false;
  }
}

function pendingSettings(): Partial<Settings> {
  return normalizeSettingsPatch(defaults, readLocal(pendingKey));
}

export function cachedSettings(): Settings | null {
  const value = readLocal(cacheKey);
  const pending = pendingSettings();

  if ((!value || typeof value !== "object") && !Object.keys(pending).length) {
    return null;
  }

  return mergeSettings(defaults, value, pending);
}

function cacheSettings(settings: Settings) {
  return writeLocal(cacheKey, settings);
}

function legacySettings(): Settings {
  const result = normalizeSettings(defaults, null);

  for (const key of Object.keys(defaults) as Setting[]) {
    try {
      if (typeof GM_getValue === "function") {
        const value = channelGetValue(key, defaults[key]);

        if (typeof value === "boolean") {
          result[key] = value;
        }
      }
    } catch {
      // Defaults remain available.
    }
  }

  return result;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(databaseName("x3-settings"), 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains("preferences")) {
        req.result.createObjectStore("preferences");
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("Banco de configurações bloqueado"));
  });
}

export async function loadSettings(): Promise<Settings> {
  const legacy = legacySettings();

  try {
    const db = await open();

    try {
      return await new Promise<Settings>((resolve, reject) => {
        const tx = db.transaction("preferences", "readwrite");
        const store = tx.objectStore("preferences");
        const request = store.get("v1");

        let next: Settings;
        let applied: Partial<Settings> = {};
        let failure: unknown;

        request.onsuccess = () => {
          try {
            applied = pendingSettings();

            next = mergeSettings(
              defaults,
              legacy,
              readLocal(cacheKey),
              request.result,
              applied,
            );

            store.put(next, "v1");
          } catch (error) {
            failure = error;
            tx.abort();
          }
        };

        tx.oncomplete = () => {
          const remaining = pendingSettings();

          for (const key of Object.keys(applied) as Setting[]) {
            if (remaining[key] === applied[key]) {
              delete remaining[key];
            }
          }

          const snapshot = mergeSettings(defaults, next, remaining);

          if (cacheSettings(snapshot)) {
            writeLocal(pendingKey, remaining);
          }

          resolve(snapshot);
        };

        tx.onerror = () => reject(tx.error);
        tx.onabort = () =>
          reject(
            failure ?? tx.error ?? new Error("Settings transaction aborted"),
          );
      });
    } finally {
      db.close();
    }
  } catch {
    return mergeSettings(
      defaults,
      legacy,
      readLocal(cacheKey),
      pendingSettings(),
    );
  }
}

let queue = Promise.resolve();

export function useSettings(initial: Settings) {
  const [settings, setSettings] = useState(initial);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const channel =
      typeof BroadcastChannel === "function"
        ? new BroadcastChannel(storageKey("x3-settings"))
        : null;
    if (channel)
      channel.onmessage = () => {
        void loadSettings()
          .then(setSettings)
          .catch(() => {});
      };
    const hydrate = () => {
      const latest = cachedSettings();
      if (latest) setSettings(latest);
    };
    window.addEventListener("x3:settings-hydrated", hydrate);
    hydrate();
    return () => {
      channel?.close();
      window.removeEventListener("x3:settings-hydrated", hydrate);
    };
  }, []);

  const bind = useCallback(
    (key: Setting): [boolean, (value: boolean) => void] => [
      settings[key],
      (value) => {
        setSettings((old) => ({ ...old, [key]: value }));

        const pending = {
          ...pendingSettings(),
          [key]: value,
        };

        const persisted = writeLocal(pendingKey, pending);

        cacheSettings(
          mergeSettings(defaults, cachedSettings() ?? settings, pending),
        );

        setSaving(true);
        queue = queue
          .catch(() => {})
          .then(async () => {
            const db = await open();

            try {
              await new Promise<void>((resolve, reject) => {
                const tx = db.transaction("preferences", "readwrite");

                const store = tx.objectStore("preferences");
                const req = store.get("v1");

                req.onsuccess = () => {
                  store.put(
                    mergeSettings(defaults, settings, req.result, {
                      [key]: value,
                    }),
                    "v1",
                  );
                };

                tx.oncomplete = () => resolve();
                tx.onabort = () =>
                  reject(tx.error ?? Error("Transação cancelada"));
                tx.onerror = () => reject(tx.error);
              });
            } finally {
              db.close();
            }

            await loadSettings();

            setError("");

            if (typeof BroadcastChannel === "function") {
              const channel = new BroadcastChannel(storageKey("x3-settings"));

              channel.postMessage("updated");
              channel.close();
            }
          })
          .catch((e) =>
            setError(
              persisted
                ? "Preferência salva localmente; sincronização pendente."
                : "Falha ao persistir preferência: " + String(e),
            ),
          )
          .finally(() => setSaving(false));
      },
    ],
    [settings],
  );

  return { settings, bind, error, saving };
}

function channelGetValue(
  key: Parameters<typeof GM_getValue>[0],
  value: Parameters<typeof GM_getValue>[1],
): ReturnType<typeof GM_getValue> {
  return GM_getValue(storageKey(key), value);
}
