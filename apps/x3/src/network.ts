import { debug } from "./debug";
import {
  emitRelayIntent,
  emitSocialAction,
  type SocialAction,
} from "./social-events";

type CapturedAction = {
  action: Extract<SocialAction, { tweetId: string }>["action"];
  id: string;
  account: string;
  field: string;
};
const socialOperations: Record<string, [CapturedAction["action"], string]> = {
  CreateRetweet: ["retweet", "create_retweet"],
  DeleteRetweet: ["unretweet", "unretweet"],
  retweetButtonUnretweetMutation: ["unretweet", "unretweet"],
  BookmarkAdd: ["bookmark", "tweet_bookmark_put"],
  BookmarkDelete: ["unbookmark", "tweet_bookmark_delete"],
  likeButtonControlUnfavoriteMutation: ["unlike", "unfavorite_tweet"],
  CreateBookmark: ["bookmark", "tweet_bookmark_put"],
  DeleteBookmark: ["unbookmark", "tweet_bookmark_delete"],
  FavoriteTweet: ["like", "favorite_tweet"],
  likeButtonControlFavoriteMutation: ["like", "favorite_tweet"],
  UnfavoriteTweet: ["unlike", "unfavorite_tweet"],
};

function captureSocialAction(
  raw: string,
  method: string,
  body: unknown,
): CapturedAction | undefined {
  try {
    const url = new URL(raw, location.href);
    if (
      !["x.com", "twitter.com", "api.x.com", "api.twitter.com"].includes(
        url.hostname,
      ) ||
      method.toUpperCase() !== "POST"
    )
      return;
    const name = url.pathname.match(/\/graphql\/[\w-]+\/(\w+)\/?$/)?.[1];
    const contract = name && socialOperations[name];
    if (!contract) return;
    const variables = parse(parse(extractBodyText(body)).variables);
    const id = variables.tweet_id ?? variables.tweetId;
    const account = accountId();
    if (typeof id !== "string" || !/^\d+$/.test(id) || !/^\d+$/.test(account)) {
      debug(
        "social-capture",
        "error",
        name || "unknown",
        "Identidade do tweet ou conta indisponível",
      );
      return;
    }
    debug(
      "social-capture",
      "attempt",
      name || "unknown",
      "Intenção GraphQL capturada",
    );
    emitRelayIntent({ action: contract[0], tweetId: id });
    return { action: contract[0], field: contract[1], id, account };
  } catch {
    return;
  }
}

function confirmSocialAction(event: CapturedAction, response: unknown) {
  const value = response as {
    errors?: unknown[];
    data?: Record<string, unknown>;
  } | null;
  if (
    !value ||
    value.errors?.length ||
    !value.data?.[event.field] ||
    event.account !== accountId()
  ) {
    debug(
      "social-capture",
      "error",
      event.action,
      "Confirmação rejeitada · esperado: " +
        event.field +
        " · campos: " +
        Object.keys(value?.data ?? {}).join(", ") +
        " · erros: " +
        (value?.errors?.length ?? 0) +
        " · conta válida: " +
        (event.account === accountId()),
    );
    return;
  }
  debug("social-capture", "ok", event.action, "Resposta GraphQL confirmada");
  emitSocialAction({ action: event.action, tweetId: event.id });
}

import { observeOperation, flushRegistry } from "./graphql-registry";
import { responseShape, inspectResponse } from "./network-shape";
import { restoreNetwork, persistNetwork } from "./network-storage";
import { accountId } from "./list-cache";

// Passive metadata-only observer. Never retain credentials or raw payloads.
declare const unsafeWindow: Window & typeof globalThis;

type Entry = {
  id: number;
  operation: string;
  queryId: string;
  endpoint: string;
  method: string;
  transport: string;
  at: number;
  status?: number;
  ms?: number;
  error?: string;
  variables?: Record<string, string>;
  relayFlags?: Record<string, boolean | number | null>;
  features?: Record<string, boolean>;
  responseShape?: Record<string, string>;
  parameterKeys?: string[];
};

const rows: Entry[] = [];
let seq = 0;
let dropped = 0;
let installed = false;
let paused = false;
let mode = "not installed";
let account = "";
let storageStatus = "initializing";
let generation = 0;
let observedResources = 0;
let hookFetch = 0;
let hookXHR = 0;
const hookWorker = 0;
const bypassedSW = 0;
let resourceObserver = "not installed";

const seenResources = new Set<string>();

const recentNetworkTimestamps = new Map<string, number>();

function markNetworkCaptured(url: string) {
  recentNetworkTimestamps.set(url, Date.now());
  if (recentNetworkTimestamps.size > 1000) {
    const firstKey = recentNetworkTimestamps.keys().next().value;
    if (firstKey) recentNetworkTimestamps.delete(firstKey);
  }
}

function wasRecentlyCaptured(url: string): boolean {
  const ts = recentNetworkTimestamps.get(url);
  return ts !== undefined && Date.now() - ts < 5000;
}

function scanResources() {
  if (paused) return;
  for (const item of performance.getEntriesByType("resource")) {
    const e = item as PerformanceResourceTiming;
    const key = e.name + "|" + e.startTime;
    if (seenResources.has(key)) continue;
    seenResources.add(key);
    observedResources++;
    if (seenResources.size > 4000)
      seenResources.delete(seenResources.values().next().value!);

    if (
      !e.name.includes("/graphql/") &&
      !["fetch", "xmlhttprequest"].includes(e.initiatorType)
    )
      continue;

    if (wasRecentlyCaptured(e.name)) continue;

    const row = begin(e.name, "UNKNOWN", "performance");
    if (row) {
      row.ms = Math.round(e.duration);
      const status = (
        e as PerformanceResourceTiming & { responseStatus?: number }
      ).responseStatus;
      if (status) row.status = status;
    }
  }
}

function checkAccount() {
  const current = accountId();
  if (current === account) return;
  const previousAccount = account;
  account = current;

  if (previousAccount !== "") {
    rows.length = 0;
    dropped = 0;
  }

  const epoch = ++generation;
  if (!current) return;

  void restoreNetwork<Entry[]>([])
    .then((old) => {
      if (epoch !== generation || accountId() !== current) return;
      const recent = old
        .filter((e) => Date.now() - e.at < 86400000)
        .slice(-500);
      rows.unshift(...recent.map((e) => ({ ...e, id: ++seq })));
      if (rows.length > 500) rows.splice(0, rows.length - 500);
      storageStatus = "ready";
    })
    .catch(() => {
      storageStatus = "unavailable";
    });
}

function flush() {
  checkAccount();
  void flushRegistry();
  if (account)
    void persistNetwork(rows.slice(-500)).catch(() => {
      storageStatus = "write failed";
    });
}

export function networkReport() {
  checkAccount();
  return {
    schema: 3,
    mode,
    storageStatus,
    paused,
    dropped,
    observedResources,
    hookFetch,
    hookXHR,
    hookWorker,
    bypassedSW,
    resourceObserver,
    entries: rows.map((x) => ({ ...x })),
  };
}

export function clearNetwork() {
  rows.length = 0;
  dropped = 0;
  generation++;
  flush();
}

export function pauseNetwork(value: boolean) {
  paused = value;
}

function shape(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value)
      .filter(([k]) => /^[a-zA-Z0-9_.-]{1,120}$/.test(k))
      .slice(0, 150)
      .map(([k, v]) => [
        k,
        Array.isArray(v) ? "array" : v === null ? "null" : typeof v,
      ]),
  );
}

function relayFlags(value: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(value).filter(
      ([key, item]) =>
        /^__relay_internal__pv__[a-zA-Z0-9_]{1,100}$/.test(key) &&
        (item === null ||
          typeof item === "boolean" ||
          (typeof item === "number" && Number.isFinite(item))),
    ),
  ) as Record<string, boolean | number | null>;
}

function flags(value: unknown) {
  if (!value || typeof value !== "object") return {};
  return Object.fromEntries(
    Object.entries(value)
      .filter(
        ([k, v]) => /^[a-zA-Z0-9_.-]{1,120}$/.test(k) && typeof v === "boolean",
      )
      .slice(0, 250),
  ) as Record<string, boolean>;
}

function parse(value: unknown): Record<string, unknown> {
  if (!value) return {};
  if (typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      if (value.includes("=")) {
        try {
          const params = new URLSearchParams(value);
          const out: Record<string, unknown> = {};
          params.forEach((v, k) => {
            if (k === "variables" || k === "features") {
              out[k] = parse(v);
            } else {
              out[k] = v;
            }
          });
          return out;
        } catch {
          return {};
        }
      }
      return {};
    }
  }
  return {};
}

function extractBodyText(body: unknown): string | undefined {
  if (!body) return undefined;
  if (typeof body === "string") return body;
  if (body instanceof URLSearchParams) return body.toString();
  if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) {
    try {
      return new TextDecoder().decode(body);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function deriveRestOperationName(pathname: string): string {
  // Extrai o nome legível do endpoint REST (ex: /i/api/1.1/jot/client_event.json -> REST:jot/client_event.json)
  const clean = pathname
    .replace(/^\/(?:i\/api|api)\/(?:1\.1|2)\//, "")
    .replace(/^\/(?:i\/api|api|1\.1|2)\//, "")
    .replace(/^\//, "");
  return clean ? `REST:${clean}` : "REST";
}

function begin(raw: string, method: string, transport: string, body?: unknown) {
  checkAccount();
  if (paused) return;
  try {
    const u = new URL(raw, location.href);
    if (
      !["x.com", "twitter.com"].some(
        (host) => u.hostname === host || u.hostname.endsWith("." + host),
      )
    )
      return;

    const m = u.pathname.match(/\/graphql\/([\w-]+)\/([\w]+)\/?$/);
    const isRest = /\/(?:i\/api|api|1\.1|2)\//.test(u.pathname);
    if (!m && !isRest) return;

    markNetworkCaptured(u.href);

    const rawBody = extractBodyText(body);
    const data = rawBody && rawBody.length < 500000 ? parse(rawBody) : {};

    const queryVars = parse(u.searchParams.get("variables"));
    const bodyVars = parse(data?.variables);
    // Se for REST e não tiver "variables", mostra o shape do próprio body/query params enviados
    const restFallbackVars =
      !m &&
      Object.keys(queryVars).length === 0 &&
      Object.keys(bodyVars).length === 0
        ? { ...Object.fromEntries(u.searchParams.entries()), ...data }
        : {};
    const mergedVars = { ...queryVars, ...bodyVars, ...restFallbackVars };

    const queryFeatures = parse(u.searchParams.get("features"));
    const bodyFeatures = parse(data?.features);
    const mergedFeatures = { ...queryFeatures, ...bodyFeatures };

    const row: Entry = {
      id: ++seq,
      operation: m?.[2] ?? deriveRestOperationName(u.pathname),
      queryId:
        m?.[1] ?? (typeof data?.queryId === "string" ? data.queryId : ""),
      // Sem redacting: mantém o pathname completo e real da requisição REST ou GraphQL
      endpoint: u.origin + u.pathname,
      parameterKeys: [...u.searchParams.keys()],
      method: (method || "GET").toUpperCase(),
      transport,
      at: Date.now(),
      variables: shape(mergedVars),
      relayFlags: relayFlags(
        Object.fromEntries(
          Object.entries(mergedVars).filter(([key]) =>
            key.startsWith("__relay_internal__pv__"),
          ),
        ),
      ),
      features: flags(mergedFeatures),
    };

    rows.push(row);
    if (rows.length > 500) {
      rows.shift();
      dropped++;
    }
    return row;
  } catch {
    return;
  }
}

function finish(row: Entry | undefined, status: number, error?: string) {
  checkAccount();
  if (row && rows.includes(row)) {
    row.status = status;
    row.ms = Date.now() - row.at;
    row.error = error;
    if (
      row.queryId &&
      status >= 200 &&
      status < 300 &&
      ["GET", "POST"].includes(row.method)
    ) {
      observeOperation({
        operation: row.operation,
        queryId: row.queryId,
        method: row.method,
        features: row.features ?? {},
        variables: row.variables,
        endpoint: row.endpoint,
        relayFlags: row.relayFlags,
        at: row.at,
        source: "network",
        verified: false,
      });
    }
  }
}

function injectPageScript(page: Window & typeof globalThis): boolean {
  // A successful DOM insertion is not proof of execution in Safari.
  // Prefer direct hooks; the page bridge is only used after an acknowledged handshake.
  void page;
  return false;
}

export function installNetwork() {
  if (installed) return;
  installed = true;

  try {
    scanResources();
    const observer = new PerformanceObserver(scanResources);
    observer.observe({ type: "resource", buffered: true });
    resourceObserver = "active";
  } catch {
    resourceObserver = "polling";
  }

  window.setInterval(scanResources, 2000);
  checkAccount();
  window.setInterval(flush, 3000);
  window.addEventListener("pagehide", flush);

  try {
    const page = typeof unsafeWindow === "undefined" ? window : unsafeWindow;
    const isSandbox = page !== window;
    mode = isSandbox ? "unsafeWindow" : "window";

    const injected = injectPageScript(page);
    if (injected) {
      mode += " + page-inject + workers + sw-bypass";
    }

    if (!injected) {
      mode += " + direct hooks";
      const original = page.fetch;
      page.fetch = function (this: Window, input, init) {
        // Native execution always takes precedence over diagnostics.
        let requestCopy: Request | undefined;
        try {
          if (
            !init?.body &&
            typeof input === "object" &&
            input !== null &&
            "clone" in input &&
            input.method === "POST"
          )
            requestCopy = input.clone();
        } catch {}
        const result = Reflect.apply(
          original,
          page,
          arguments,
        ) as Promise<Response>;

        try {
          hookFetch++;

          const req =
            typeof input === "object" && input !== null && "url" in input
              ? (input as Request)
              : undefined;

          const url = req?.url ?? String(input);
          const method = init?.method ?? req?.method ?? "GET";
          const row = begin(url, method, "fetch", init?.body);
          const action = captureSocialAction(url, method, init?.body);
          const actionPromise =
            !action && requestCopy
              ? requestCopy
                  .text()
                  .then((body) => captureSocialAction(url, method, body))
                  .catch(() => undefined)
              : Promise.resolve(action);
          void result
            .then(async (res) => {
              const copy = res.clone();
              const candidate = await actionPromise;
              if (!res.ok) {
                if (candidate)
                  debug(
                    "social-capture",
                    "error",
                    candidate.action,
                    "HTTP " + res.status,
                  );
                return;
              }
              if (candidate) confirmSocialAction(candidate, await copy.json());
            })
            .catch(() => {});

          void result
            .then(
              (res) => {
                try {
                  finish(row, res.status);

                  if (row) {
                    void inspectResponse(res)
                      .then((shape) => {
                        if (shape) row.responseShape = shape;
                      })
                      .catch(() => {});
                  }
                } catch {
                  // Observer failures must not affect native consumers.
                }
              },
              () => {
                try {
                  finish(row, 0, "network rejection");
                } catch {}
              },
            )
            .catch(() => {});
        } catch {
          // Preserve the original native promise in every case.
        }

        return result;
      };

      const proto = page.XMLHttpRequest.prototype;
      const open = proto.open;
      const send = proto.send;
      const pending = new WeakMap<
        XMLHttpRequest,
        { url: string; method: string }
      >();

      proto.open = function (
        this: XMLHttpRequest,
        method: string,
        url: string | URL,
        ...rest: unknown[]
      ) {
        pending.set(this, { url: String(url), method });
        return Reflect.apply(open, this, [method, url, ...rest]);
      } as typeof open;

      proto.send = function (this: XMLHttpRequest, body) {
        hookXHR++;
        const p = pending.get(this);
        const row = p ? begin(p.url, p.method, "xhr", body) : undefined;
        const action = p
          ? captureSocialAction(p.url, p.method, body)
          : undefined;
        if (action)
          this.addEventListener(
            "load",
            () => {
              try {
                if (this.status >= 200 && this.status < 300)
                  confirmSocialAction(
                    action,
                    this.responseType === "json"
                      ? this.response
                      : JSON.parse(this.responseText),
                  );
              } catch {}
            },
            { once: true },
          );
        if (row)
          this.addEventListener(
            "loadend",
            () => {
              finish(
                row,
                this.status,
                this.status === 0 ? "network failure or abort" : undefined,
              );
              try {
                if (row && this.responseType === "json")
                  row.responseShape = responseShape(this.response);
                else if (
                  row &&
                  (!this.responseType || this.responseType === "text") &&
                  this.responseText.length < 524288 &&
                  /json/i.test(this.getResponseHeader("content-type") ?? "")
                )
                  row.responseShape = responseShape(
                    JSON.parse(this.responseText),
                  );
              } catch {}
            },
            { once: true },
          );
        try {
          return send.call(this, body);
        } catch (error) {
          finish(row, 0, "synchronous XHR failure");
          throw error;
        }
      };
    }
  } catch {
    mode += " + hook-failed";
  }
}
