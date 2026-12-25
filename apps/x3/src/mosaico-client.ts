import { storageKey } from "./channel";
import {
  enqueueMosaicoMutation,
  deferMosaicoMutations,
} from "./mutation-queue";
import { accountId } from "./list-cache";
const BASE = "https://dev.mosaico.migos.club/v1";
declare function GM_getValue(
  key: string,
  fallback: string,
): string | Promise<string>;
declare function GM_setValue(key: string, value: string): void | Promise<void>;
declare function GM_xmlhttpRequest(options: {
  method: string;
  url: string;
  headers: Record<string, string>;
  data?: string;
  anonymous: boolean;
  timeout: number;
  redirect: "error";
  onload: (response: {
    status: number;
    responseText: string;
    finalUrl?: string;
    responseHeaders?: string;
  }) => void;
  onerror: () => void;
  ontimeout: () => void;
}): unknown;

export async function configureMosaico(account: string, token: string) {
  if (!/^\d+$/.test(account)) throw Error("Conta indisponível");
  await channelSetValue("mosaico:token:" + account, token.trim());
}

export async function hasMosaicoCredential(account: string): Promise<boolean> {
  if (!/^\d+$/.test(account)) return false;
  return Boolean(await channelGetValue("mosaico:token:" + account, ""));
}

export async function mosaicoRequest<T>(
  account: string,
  method: "GET" | "POST" | "PUT",
  path: string,
  body?: unknown,
  lease?: string,
  candidate?: string,
): Promise<T> {
  if (
    method !== "GET" &&
    !path.endsWith("/heartbeat") &&
    !(method === "POST" && path === "/activity/" + account + "/users/batch")
  ) {
    if (account !== accountId()) throw Error("Conta alterada");
    return enqueueMosaicoMutation(new AbortController().signal, () =>
      mosaicoRequestDirect<T>(account, method, path, body, lease, candidate),
    );
  }
  return mosaicoRequestDirect<T>(account, method, path, body, lease, candidate);
}

async function mosaicoRequestDirect<T>(
  account: string,
  method: "GET" | "POST" | "PUT",
  path: string,
  body?: unknown,
  lease?: string,
  candidate?: string,
): Promise<T> {
  if (account !== accountId()) throw Error("Conta alterada");
  if (!/^\d+$/.test(account)) throw Error("Conta indisponível");
  if (!/^\/[a-zA-Z0-9_/?=&%-]+$/.test(path) || path.includes(".."))
    throw Error("Endpoint inválido");
  const token =
    candidate ?? (await channelGetValue("mosaico:token:" + account, ""));
  if (!token) throw Error("Configure a credencial Mosaico");
  return new Promise<T>((resolve, reject) => {
    GM_xmlhttpRequest({
      method,
      url: BASE + path,
      anonymous: true,
      timeout: 30000,
      redirect: "error",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        ...(lease ? { "X-Operation-Lease": lease } : {}),
      },
      data: body === undefined ? undefined : JSON.stringify(body),
      onload: (response) => {
        if (response.finalUrl && !response.finalUrl.startsWith(BASE + "/")) {
          reject(Error("Redirecionamento inesperado"));
          return;
        }
        if (response.status === 429) {
          const retry = response.responseHeaders
            ?.match(/^retry-after:\s*(.+)$/im)?.[1]
            ?.trim();
          const delay =
            retry && /^\d+$/.test(retry)
              ? Number(retry) * 1000
              : retry
                ? Date.parse(retry) - Date.now()
                : 0;
          deferMosaicoMutations(
            Date.now() + Math.max(300000, Number.isFinite(delay) ? delay : 0),
          );
        }
        if (response.status < 200 || response.status >= 300) {
          let detail = "";
          try {
            const payload = JSON.parse(response.responseText);
            const code =
              typeof payload.error === "string" &&
              /^[A-Z_]{1,80}$/.test(payload.error)
                ? payload.error
                : "";
            const issues = Array.isArray(payload.issues)
              ? payload.issues
                  .slice(0, 10)
                  .map((issue: { path?: unknown; code?: unknown }) =>
                    JSON.stringify({
                      path: issue.path,
                      code: issue.code,
                    }).slice(0, 200),
                  )
                  .join(", ")
              : "";
            detail = [code, issues].filter(Boolean).join(" · ");
          } catch {}
          reject(
            Error(
              "Mosaico HTTP " +
                response.status +
                (detail ? " · " + detail : ""),
            ),
          );
          return;
        }
        try {
          resolve(JSON.parse(response.responseText) as T);
        } catch {
          reject(Error("Resposta Mosaico inválida"));
        }
      },
      onerror: () => reject(Error("Mosaico indisponível")),
      ontimeout: () => reject(Error("Tempo limite Mosaico")),
    });
  });
}

export async function mosaicoPages<T>(
  account: string,
  path: string,
): Promise<T[]> {
  const items: T[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  do {
    const page: { items: T[]; nextCursor: string | null } =
      await mosaicoRequest(
        account,
        "GET",
        path +
          "?limit=100" +
          (cursor ? "&after=" + encodeURIComponent(cursor) : ""),
      );
    if (
      !Array.isArray(page.items) ||
      (page.nextCursor !== null && typeof page.nextCursor !== "string")
    )
      throw Error("Paginação inválida");
    items.push(...page.items);
    cursor = page.nextCursor;
    if (cursor !== null) {
      if (!cursor || seen.has(cursor)) throw Error("Cursor repetido");
      seen.add(cursor);
    }
  } while (cursor !== null);
  return items;
}

export async function validateMosaicoCredential(
  account: string,
  candidate?: string,
) {
  const page = await mosaicoRequest<{ items: unknown[] }>(
    account,
    "GET",
    "/lists?limit=1",
    undefined,
    undefined,
    candidate,
  );
  if (!Array.isArray(page.items)) throw Error("Resposta Mosaico inválida");
}

function channelGetValue(
  key: Parameters<typeof GM_getValue>[0],
  value: Parameters<typeof GM_getValue>[1],
): ReturnType<typeof GM_getValue> {
  return GM_getValue(storageKey(key), value);
}

function channelSetValue(
  key: Parameters<typeof GM_setValue>[0],
  value: Parameters<typeof GM_setValue>[1],
): ReturnType<typeof GM_setValue> {
  return GM_setValue(storageKey(key), value);
}
