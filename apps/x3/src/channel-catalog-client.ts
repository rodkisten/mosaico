import {
  catalogUrl,
  parseCatalog,
  type ChannelCatalog,
} from "./channel-catalog";

declare const GM_xmlhttpRequest: (options: {
  method: "GET";
  url: string;
  timeout: number;
  anonymous: boolean;
  onload: (response: { status: number; responseText: string }) => void;
  onerror: () => void;
  ontimeout: () => void;
}) => void;

const cacheKey = "x3:channel-catalog:v1";

export function cachedCatalog(): ChannelCatalog | undefined {
  try {
    const source = localStorage.getItem(cacheKey);

    return source ? parseCatalog(source) : undefined;
  } catch {
    return;
  }
}

let pending: Promise<ChannelCatalog> | undefined;

export function fetchCatalog(): Promise<ChannelCatalog> {
  if (pending) return pending;

  pending = new Promise<ChannelCatalog>((resolve, reject) => {
    if (typeof GM_xmlhttpRequest !== "function") {
      reject(new Error("Catalog transport unavailable"));
      return;
    }

    GM_xmlhttpRequest({
      method: "GET",
      url: `${catalogUrl}?t=${Date.now()}`,
      timeout: 10000,
      anonymous: true,
      onload: ({ status, responseText }) => {
        if (status !== 200) {
          reject(new Error(`Catalog HTTP ${status}`));
          return;
        }

        try {
          const catalog = parseCatalog(responseText);

          try {
            localStorage.setItem(cacheKey, responseText);
          } catch {}

          resolve(catalog);
        } catch (error) {
          reject(error);
        }
      },
      onerror: () => reject(new Error("Catalog unavailable")),
      ontimeout: () => reject(new Error("Catalog timeout")),
    });
  }).finally(() => {
    pending = undefined;
  });

  return pending;
}
