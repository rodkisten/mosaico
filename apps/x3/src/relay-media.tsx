import { relayChannelStore } from "./relay-channel-store";
import { RelayChannelCombobox } from "./RelayChannelCombobox";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Badge } from "../components/ui/badge";
import { Alert } from "../components/ui/alert";
import {
  matchAcceptance,
  matchRemoteStatus,
  applyRemoteStatus,
  markRemoteMissing,
  deliveryState,
  resumableDelivery,
  remoteTerminal,
  tweetIdentity,
  sameRelayTweet,
  validRelayDestination,
  validRelayPreference,
  type RemoteJob,
  type RemoteStatus,
} from "./relay-remote";
import { relayCheckPayload, confirmedRelayIndexes } from "./relay-batch";
import { RelayHttpError, parseRetryAfter, relayRetryAt } from "./relay-retry";
import {
  withRelayLock,
  relayIdentity,
  relayCooldown,
  deferRelay,
} from "./relay-coordination";
import { RelayLikesPanel } from "./RelayLikesPanel";
import { isOwnLikesTimeline, type RelayLike } from "./relay-likes";
import { storageKey } from "./channel";
import { relayPermalink, subscribeRelayIntents } from "./social-events";
import { useEffect, useRef, useState } from "react";
import {
  decodeRelayChannelCache,
  encodeRelayChannelCache,
  relayChannelScope,
  type RelayChannel,
} from "./relay-channel-cache";
import { FeatureToggle } from "./ListPanel";
import { accountId } from "./list-cache";
import { debug } from "./debug";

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
  redirect: "error";
  timeout: number;
  onload: (response: {
    status: number;
    responseText: string;
    finalUrl?: string;
    responseHeaders?: string;
  }) => void;
  onerror: () => void;
  ontimeout: () => void;
}): unknown;

type Action = "retweet" | "bookmark" | "like";
type Config = {
  enabled: boolean;
  url: string;
  token: string;
  channel: string;
  retweet: boolean;
  bookmark: boolean;
  like: boolean;
  captureTimeline: boolean;
};
const defaults: Config = {
  enabled: false,
  url: "https://relay.migos.club",
  token: "",
  channel: "",
  retweet: false,
  bookmark: false,
  like: false,
  captureTimeline: false,
};
type Delivery = {
  id: string;
  action: Action;
  url: string;
  channel: string;
  origin: string;
  attempts: number;
  nextAt: number;
  createdAt: number;
  sentAt?: number;
  uncertain?: boolean;
  remoteId?: string;
  remoteStatus?: RemoteStatus;
  remoteDestination?: string;
  remoteMissing?: boolean;
  error?: string;
};
const locks = new Map<string, Promise<void>>();
const active = new Set<string>();
const configWrites = new Map<string, Promise<void>>();
function persistConfig(account: string, patch: Partial<Config>) {
  const next = (configWrites.get(account) ?? Promise.resolve())
    .catch(() => {})
    .then(async () => {
      const current = await load(account);
      await channelSetValue(
        "relay:config:" + account,
        JSON.stringify({ ...current, ...patch }),
      );
    });
  configWrites.set(account, next);
  return next;
}
const queueKey = (account: string) => "relay:queue:" + account;
async function readQueue(account: string): Promise<Delivery[]> {
  return JSON.parse(await channelGetValue(queueKey(account), "[]"));
}
function mutateQueue(
  account: string,
  update: (rows: Delivery[], delivered: Set<string>) => Delivery[],
) {
  const next = (locks.get(account) ?? Promise.resolve())
    .catch(() => {})
    .then(async () => {
      await withRelayLock(account, "queue", async () => {
        const rows = await readQueue(account);
        const delivered = new Set<string>(
          JSON.parse(await channelGetValue("relay:delivered:" + account, "[]")),
        );
        const next = update(rows, delivered);
        const retained = new Set(next.map((row) => row.id));
        const removed = rows.filter(
          (row) => row.sentAt && !retained.has(row.id),
        );
        if (removed.length) {
          const key = "relay:delivered:" + account;
          const known = new Set<string>(
            JSON.parse(await channelGetValue(key, "[]")),
          );
          for (const row of removed) {
            const tweetId = tweetIdentity(row.url);
            known.add(row.id);
            if (tweetId)
              known.add(
                relayIdentity(tweetId, row.action, row.origin, row.channel),
              );
          }
          await channelSetValue(key, JSON.stringify([...known]));
        }
        await channelSetValue(queueKey(account), JSON.stringify(next));
      });
    });
  locks.set(account, next);
  return next;
}
function explain(status: number) {
  if (status === 401 || status === 403)
    return "Autenticação recusada. Confira o token e as permissões do canal.";
  if (status === 429)
    return "Limite de requisições atingido. O envio será retomado com backoff.";
  if (status >= 500)
    return "Relay indisponível ou erro interno. A mídia permanece na fila.";
  if (status === 404)
    return "Endpoint ou recurso não encontrado. Confira a URL e o tweet.";
  return "Relay recusou a solicitação. Confira a configuração e os detalhes da resposta.";
}
function detail(value: unknown, token: string): string {
  if (!value || typeof value !== "object") return "";
  const row = value as Record<string, unknown>;
  return ["code", "error", "message", "detail", "description"]
    .flatMap((key) => {
      const item = row[key];
      if (typeof item !== "string" && typeof item !== "number") return [];
      return [key + ": " + String(item)];
    })
    .join(" · ")
    .split(token || "\\0")
    .join("[redigido]")
    .replace(/Bearer\s+[^\s]+/gi, "Bearer [redigido]")
    .slice(0, 600);
}
export function useRelayQueue() {
  const [rows, setRows] = useState<Delivery[]>([]);
  useEffect(() => {
    let alive = true;
    let refreshing = false;
    let currentAccount = "";
    const refresh = async () => {
      const account = accountId();
      if (account !== currentAccount) {
        currentAccount = account;
        setRows([]);
      }
      if (refreshing) return;
      refreshing = true;
      try {
        const next = /^\d+$/.test(account) ? await readQueue(account) : [];
        if (alive && account === accountId() && account === currentAccount) {
          setRows(next);
        }
      } catch {
        // Preserve the last successful snapshot on transient storage errors.
      } finally {
        refreshing = false;
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 1000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);
  return rows;
}
export function RelayBadge() {
  const rows = useRelayQueue();
  const count = rows.filter(
    (row) => !row.sentAt && !remoteTerminal(row.remoteStatus),
  ).length;
  return count ? (
    <Badge variant="destructive" aria-label={count + " envios pendentes"}>
      {count}
    </Badge>
  ) : null;
}
const status = new Map<string, string>();
const timelineStats = new Map<
  string,
  { likes: number; bookmarks: number; duplicates: number }
>();
const timelineSeen = new Map<string, Set<string>>();
let lastCapture = "Nenhuma ação social recebida nesta sessão";
async function load(account: string): Promise<Config> {
  if (!/^\d+$/.test(account)) return defaults;
  const saved = JSON.parse(
    await channelGetValue("relay:config:" + account, "{}"),
  );
  return { ...defaults, ...saved, url: saved.url || defaults.url };
}
function endpoint(config: Config, path: string) {
  const url = new URL(config.url);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  )
    throw Error("Informe a origem HTTPS do Relay");
  return url.origin + path;
}
function request(
  config: Config,
  path: string,
  body?: unknown,
  reconcile = false,
): Promise<unknown> {
  const url = endpoint(config, path);
  if (!config.token.trim()) throw Error("Token necessário");
  return new Promise((resolve, reject) =>
    GM_xmlhttpRequest({
      method: body ? "POST" : "GET",
      url,
      anonymous: true,
      redirect: "error",
      timeout: path === "/batch" ? 300000 : 60000,
      headers: {
        Authorization: "Bearer " + config.token.trim(),
        "Content-Type": "application/json",
      },
      data: body ? JSON.stringify(body) : undefined,
      onload: (res) => {
        try {
          if (res.finalUrl && res.finalUrl !== url)
            throw Error("Redirecionamento inesperado");
          const retryAfter = parseRetryAfter(res.responseHeaders);

          let value;

          try {
            value = JSON.parse(res.responseText);
          } catch {
            throw new RelayHttpError(
              "HTTP " +
                res.status +
                " Resposta não JSON. Confira o endpoint ou proxy.",
              res.status,
              retryAfter,
            );
          }

          const batchOutcome =
            reconcile &&
            path === "/batch" &&
            [200, 207, 409, 502].includes(res.status) &&
            Array.isArray(value?.results);

          if (
            !batchOutcome &&
            (res.status < 200 || res.status >= 300 || value?.ok === false)
          ) {
            throw new RelayHttpError(
              "HTTP " +
                res.status +
                " " +
                explain(res.status) +
                " " +
                detail(value, config.token),
              res.status,
              retryAfter,
            );
          }

          resolve(value);
        } catch (error) {
          reject(error);
        }
      },
      onerror: () => reject(Error("Falha de conexão")),
      ontimeout: () => reject(Error("Tempo limite")),
    }),
  );
}
async function preloadRelayChannels(account: string) {
  if (!/^\d+$/.test(account) || account !== accountId()) return;

  const config = await load(account);
  if (!config.token.trim() || account !== accountId()) return;

  const scope = await relayChannelScope(account, config.url, config.token);

  if (account !== accountId()) return;

  const channels = await relayChannelStore.discover(scope, () =>
    request(config, "/channels"),
  );

  if (account !== accountId()) return;

  const latest = await load(account);
  const latestScope = await relayChannelScope(
    account,
    latest.url,
    latest.token,
  );

  if (account !== accountId() || scope !== latestScope) return;

  await channelSetValue(
    "relay:channels:" + account,
    encodeRelayChannelCache(scope, channels),
  );
}

export function installRelayMedia() {
  void preloadRelayChannels(accountId()).catch(() => {});
  const timer = window.setInterval(() => void drain(accountId()), 5000);
  let scanning = false;
  let disposed = false;
  let pending = false;
  let scheduled: number | undefined;
  const scan = async () => {
    if (disposed || document.hidden) return;
    if (scanning) {
      pending = true;
      return;
    }
    scanning = true;
    pending = false;
    try {
      await captureRelayTimeline();
    } catch (error) {
      debug("relay", "error", "timeline", String(error));
    } finally {
      scanning = false;
      if (pending) schedule();
    }
  };
  const schedule = () => {
    if (disposed || scheduled !== undefined) return;
    scheduled = window.setTimeout(() => {
      scheduled = undefined;
      void scan();
    }, 400);
  };
  const observer = new MutationObserver((records) => {
    if (
      records.some((record) => {
        const target = record.target;
        return (
          target instanceof Element &&
          (Boolean(target.closest('article[data-testid="tweet"]')) ||
            Array.from(record.addedNodes).some(
              (node) =>
                node instanceof Element &&
                (node.matches('article[data-testid="tweet"]') ||
                  Boolean(node.querySelector('article[data-testid="tweet"]'))),
            ))
        );
      })
    )
      schedule();
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["data-testid"],
  });
  document.addEventListener("visibilitychange", schedule);
  window.addEventListener("popstate", schedule);
  const captureTimer = window.setInterval(schedule, 5000);
  schedule();
  const online = () => {
    void preloadRelayChannels(accountId()).catch(() => {});
    void drain(accountId());
  };
  window.addEventListener("online", online);
  const unsubscribe = subscribeRelayIntents((event) => {
    if (
      !("tweetId" in event) ||
      !["retweet", "bookmark", "like"].includes(event.action)
    )
      return;
    const account = event.account;
    lastCapture = event.action + " · " + event.tweetId;
    if (!/^\d+$/.test(account) || !/^\d+$/.test(event.tweetId)) {
      status.set(
        account,
        "Evento recebido, mas conta ou tweet não identificado",
      );
      return;
    }
    deliver({
      action: event.action as Action,
      id: event.tweetId,
      account,
      url: event.url,
    });
  });
  return () => {
    disposed = true;
    observer.disconnect();
    window.clearTimeout(scheduled);
    document.removeEventListener("visibilitychange", schedule);
    window.removeEventListener("popstate", schedule);
    unsubscribe();
    window.clearInterval(timer);
    window.clearInterval(captureTimer);
    window.removeEventListener("online", online);
  };
}

function relayToast(message: string, error = false) {
  const host = document.querySelector("dialog[open]") ?? document.body;
  host.querySelector("[data-x3-relay-toast]")?.remove();
  const toast = document.createElement("div");
  toast.dataset.x3RelayToast = "true";
  toast.setAttribute("role", error ? "alert" : "status");
  toast.className =
    "xthree:fixed xthree:bottom-20 xthree:left-1/2 xthree:z-[2147483647] xthree:w-max xthree:max-w-[90vw] xthree:-translate-x-1/2 xthree:rounded-xl xthree:bg-neutral-900 xthree:px-4 xthree:py-3 xthree:text-sm xthree:text-white xthree:shadow-xl";
  toast.textContent = message;
  host.append(toast);
  window.setTimeout(() => toast.remove(), 3500);
}

function deliver(event: {
  action: Action;
  id: string;
  account: string;
  url: string;
}) {
  void (async () => {
    await configWrites.get(event.account);
    const config = await load(event.account);
    if (
      !config.enabled ||
      !config[event.action] ||
      event.account !== accountId()
    ) {
      status.set(
        event.account,
        !config.enabled
          ? "Evento recebido · Relay desativado nas configurações salvas"
          : !config[event.action]
            ? "Evento recebido · gatilho " + event.action + " desativado"
            : "Evento recebido · conta alterada",
      );
      return;
    }
    const id = relayIdentity(
      event.id,
      event.action,
      config.url,
      config.channel,
    );
    let added = false;
    await mutateQueue(event.account, (rows, delivered) => {
      if (delivered.has(id)) return rows;
      if (rows.some((row) => row.id === id)) return rows;
      added = true;
      return [
        ...rows.filter(
          (row) => !row.sentAt || Date.now() - row.sentAt < 7 * 86400000,
        ),
        {
          id,
          action: event.action,
          url: event.url,
          channel: config.channel,
          origin: config.url,
          attempts: 0,
          nextAt: Date.now() + 500 + Math.random() * 1000,
          createdAt: Date.now(),
        },
      ];
    });
    if (!added) return;
    status.set(event.account, "Mídia adicionada à fila");
    if (event.account === accountId())
      relayToast("Mídia adicionada à fila do Relay");
    debug("relay", "queued", event.action, event.url);
    void drain(event.account);
  })().catch(() => {
    status.set(event.account, "Falha ao persistir fila local");
    if (event.account === accountId())
      relayToast("Falha ao adicionar mídia à fila", true);
  });
}

async function captureRelayTimeline() {
  const path = location.pathname;
  const account = accountId();
  if (!/^\d+$/.test(account)) return;
  const action = isOwnLikesTimeline()
    ? "like"
    : /^\/i\/bookmarks(?:\/[^/]+)?\/?$/.test(path)
      ? "bookmark"
      : undefined;
  if (!action) return;
  await configWrites.get(account);
  const config = await load(account);
  if (!config.enabled || !config.captureTimeline || !config[action]) return;
  const guard = () =>
    location.pathname === path &&
    accountId() === account &&
    (action !== "like" || isOwnLikesTimeline());
  if (!guard()) return;
  const tweets = new Map<string, RelayLike>();
  for (const article of document.querySelectorAll(
    'article[data-testid="tweet"]',
  )) {
    const link = article.querySelector<HTMLAnchorElement>("a:has(time)");
    const id = link?.pathname.match(/^\/[^/]+\/status\/(\d+)$/)?.[1];
    if (!id || !link || link.origin !== location.origin) continue;
    if (
      !article.querySelector(
        action === "like"
          ? '[data-testid="unlike"]'
          : '[data-testid="removeBookmark"]',
      )
    )
      continue;
    tweets.set(id, { id, url: "https://x.com" + link.pathname });
  }
  if (!tweets.size || !guard()) return;
  const scope = JSON.stringify([account, config.url, config.channel]);
  const seen = timelineSeen.get(scope) ?? new Set<string>();
  const fresh = [...tweets.values()].filter(
    (tweet) => !seen.has(action + ":" + tweet.id),
  );
  if (!fresh.length) return;
  const added = await enqueueRelayLikes(account, fresh, config, action, guard);
  if (!guard()) return;
  for (const tweet of fresh) seen.add(action + ":" + tweet.id);
  timelineSeen.set(scope, seen);
  const stats = timelineStats.get(scope) ?? {
    likes: 0,
    bookmarks: 0,
    duplicates: 0,
  };
  timelineStats.set(scope, {
    likes: stats.likes + (action === "like" ? added : 0),
    bookmarks: stats.bookmarks + (action === "bookmark" ? added : 0),
    duplicates: stats.duplicates + fresh.length - added,
  });
  if (added) {
    lastCapture = action + " · " + added + " capturados na página";
    status.set(account, lastCapture);
  }
}

async function enqueueRelayLikes(
  account: string,
  tweets: RelayLike[],
  expected: Pick<Config, "url" | "channel" | "token">,
  action: "like" | "bookmark" = "like",
  guard?: () => boolean,
): Promise<number> {
  await configWrites.get(account);

  const config = await load(account);

  if (
    !/^\d+$/.test(account) ||
    account !== accountId() ||
    !config.enabled ||
    !config.token.trim()
  ) {
    throw Error("Relay indisponível ou conta alterada");
  }

  if (
    config.url !== expected.url ||
    config.channel !== expected.channel ||
    config.token !== expected.token
  ) {
    throw Error(
      "Destino ou credencial mudou. Salve as configurações antes de importar.",
    );
  }
  if (!validRelayPreference(config.channel))
    throw Error("Selecione um destino numérico válido antes de importar.");
  endpoint(config, "/relay/queue");

  let added = 0;

  await mutateQueue(account, (rows, delivered) => {
    if (account !== accountId() || (guard && !guard())) return rows;
    const known = new Set(
      rows.map((row) => {
        const tweetId = row.url.match(/\/status\/(\d+)/)?.[1];

        return tweetId
          ? relayIdentity(tweetId, row.action, row.origin, row.channel)
          : row.id;
      }),
    );

    const next = [...rows];

    for (const tweet of tweets) {
      if (!/^\d+$/.test(tweet.id)) continue;

      const id = relayIdentity(tweet.id, action, config.url, config.channel);

      if (known.has(id) || delivered.has(id)) continue;

      known.add(id);

      next.push({
        id,
        action,
        url: tweet.url,
        channel: config.channel,
        origin: config.url,
        attempts: 0,
        nextAt: Date.now(),
        createdAt: Date.now(),
      });

      added++;
    }

    return next;
  });

  void drain(account);

  return added;
}

function recoveryPermalink(url: string) {
  const id = tweetIdentity(url);
  if (!id || !/^\/i(?:\/web)?\/status\//.test(new URL(url).pathname)) {
    return url;
  }
  const candidate = relayPermalink(id);
  return tweetIdentity(candidate) === id &&
    !new URL(candidate).pathname.startsWith("/i/")
    ? candidate
    : url;
}

function canRetryResolver(row: Delivery, origin: string) {
  return Boolean(
    row.remoteId &&
    !row.sentAt &&
    !row.uncertain &&
    row.origin === origin &&
    row.remoteStatus === "failed" &&
    /^Relay delivery HTTP 422 · (?:resolver_failed, )?social-resolver$/.test(
      (row.error ?? "").replace(/^error: /, ""),
    ),
  );
}

async function retryResolverDelivery(
  account: string,
  id: string,
  correctedUrl?: string,
) {
  await withRelayLock(account, "delivery", async () => {
    const config = await load(account);
    if (
      account !== accountId() ||
      !config.enabled ||
      !navigator.onLine ||
      relayCooldown(account) > Date.now()
    ) {
      throw Error("Relay indisponível para reprocessamento");
    }
    const row = (await readQueue(account)).find((item) => item.id === id);
    if (!row || !canRetryResolver(row, config.url)) {
      throw Error("Entrega não elegível");
    }
    const url = correctedUrl?.trim() || row.url;
    if (!sameRelayTweet(row.url, url)) {
      throw Error("O link precisa corresponder ao mesmo tweet");
    }
    await mutateQueue(account, (items) =>
      items.map((item) =>
        item.id === row.id && !item.sentAt
          ? {
              ...item,
              remoteStatus: "uncertain",
              uncertain: true,
              nextAt: Date.now() + 15000,
              error: "Reprocessamento aguardando confirmação do Relay.",
            }
          : item,
      ),
    );
    if (account !== accountId()) {
      throw Error("Conta alterada; reconciliação pendente");
    }
    await request(config, "/relay/queue/retry", {
      id: row.remoteId,
      expectedError: row.error?.replace(/^error: /, ""),
      url,
    });
    const response = await request(config, "/relay/queue/status", {
      ids: [row.remoteId],
    });
    const { matched, missingRows } = matchRemoteStatus([row], response);
    await applyRemoteJobs(account, config, matched, missingRows);
  });
}

async function reconcileDelivery(account: string, id: string) {
  if (account !== accountId() || !navigator.onLine) {
    throw Error("Conta indisponível ou conexão offline");
  }
  await withRelayLock(account, "delivery", async () => {
    const config = await load(account);
    if (account !== accountId() || !config.enabled) {
      throw Error("Relay indisponível");
    }
    if (relayCooldown(account) > Date.now()) {
      throw Error("Aguarde o limite de requisições do Relay");
    }
    const row = (await readQueue(account)).find((item) => item.id === id);
    if (!row || row.sentAt || row.origin !== config.url) {
      throw Error("Entrega indisponível para reconciliação");
    }
    if (row.nextAt > Date.now()) {
      throw Error("Aguarde o horário da próxima verificação");
    }
    if (row.remoteId && !remoteTerminal(row.remoteStatus)) {
      const response = await request(config, "/relay/queue/status", {
        ids: [row.remoteId],
      });
      const { matched, missingRows } = matchRemoteStatus([row], response);
      await applyRemoteJobs(account, config, matched, missingRows);
    } else if (row.uncertain && validRelayDestination(row.channel)) {
      await reconcileUncertain(account, config, [row]);
    } else {
      throw Error("Entrega não permite reconciliação individual");
    }
  });
}

async function drain(account: string) {
  if (!/^\d+$/.test(account) || active.has(account) || !navigator.onLine)
    return;

  active.add(account);

  try {
    await withRelayLock(account, "delivery", async () => {
      if (relayCooldown(account) > Date.now()) return;

      await drainOne(account);
    });
  } catch (error) {
    status.set(account, String(error));
  } finally {
    active.delete(account);
  }
}

async function confirmRows(
  account: string,
  config: Config,
  rows: Delivery[],
): Promise<Set<string>> {
  if (!rows.length) return new Set();

  const response = await request(
    config,
    "/media/check",
    relayCheckPayload(rows),
  );

  const indexes = confirmedRelayIndexes(response, rows.length);

  const confirmed = new Set(
    rows.filter((_, index) => indexes.has(index)).map((row) => row.id),
  );

  if (confirmed.size) {
    await mutateQueue(account, (items) =>
      items.map((item) =>
        confirmed.has(item.id) && !item.sentAt
          ? {
              ...item,
              sentAt: Date.now(),
              uncertain: false,
              remoteMissing: false,
              remoteStatus: "sent",
              error: undefined,
            }
          : item,
      ),
    );
  }

  return confirmed;
}

async function holdRows(
  account: string,
  rows: Delivery[],
  message: string,
  uncertain: boolean,
  nextAt: number,
  rejected = false,
) {
  const ids = new Set(rows.map((row) => row.id));

  await mutateQueue(account, (items) =>
    items.map((item) =>
      ids.has(item.id) && !item.sentAt
        ? {
            ...item,
            uncertain,
            ...(rejected ? { remoteStatus: "failed" as const } : {}),
            error: message,
            attempts: item.attempts + 1,
            nextAt,
          }
        : item,
    ),
  );
}

async function reconcileUncertain(
  account: string,
  config: Config,
  rows: Delivery[],
) {
  const due = new Set(
    rows
      .filter(
        (row) =>
          !row.sentAt &&
          row.uncertain &&
          row.origin === config.url &&
          validRelayDestination(row.channel) &&
          row.nextAt <= Date.now(),
      )
      .map((row) => row.id),
  );
  const candidates = (await readQueue(account)).filter(
    (row) =>
      due.has(row.id) &&
      !row.sentAt &&
      row.uncertain &&
      row.origin === config.url,
  );
  const first = candidates[0];
  if (!first || account !== accountId()) return;
  const pending = candidates
    .filter((row) => row.channel === first.channel)
    .slice(0, 5);
  try {
    await confirmRows(account, config, pending);
  } finally {
    const ids = new Set(pending.map((row) => row.id));
    await mutateQueue(account, (items) =>
      items.map((item) =>
        ids.has(item.id) && !item.sentAt
          ? { ...item, nextAt: Math.max(item.nextAt, Date.now() + 60000) }
          : item,
      ),
    );
  }
}

async function applyRemoteJobs(
  account: string,
  config: Config,
  jobs: Map<string, RemoteJob>,
  missingRows = new Set<string>(),
) {
  await mutateQueue(account, (items) =>
    items.map((item) => {
      const job = jobs.get(item.id);
      if (item.sentAt) return item;
      if (missingRows.has(item.id)) return markRemoteMissing(item);
      if (!job) return item;
      const next = applyRemoteStatus(item, job);
      return {
        ...next,
        error: job.error
          ? detail({ error: job.error }, config.token)
          : undefined,
      };
    }),
  );
}

async function drainOne(account: string) {
  if (!/^\d+$/.test(account) || !navigator.onLine) return;
  try {
    const config = await load(account);
    if (!config.enabled || account !== accountId()) return;
    const rows = await readQueue(account);
    const polling = rows
      .filter(
        (row) =>
          row.remoteId &&
          !row.sentAt &&
          !remoteTerminal(row.remoteStatus) &&
          row.origin === config.url &&
          row.nextAt <= Date.now(),
      )
      .slice(0, 50);
    if (polling.length) {
      const response = await request(config, "/relay/queue/status", {
        ids: [...new Set(polling.map((row) => row.remoteId))],
      });
      const { matched, missingRows } = matchRemoteStatus(polling, response);
      await applyRemoteJobs(account, config, matched, missingRows);
      if (missingRows.size)
        debug(
          "relay",
          "error",
          "remote-status",
          missingRows.size + " referências remotas ausentes",
        );
    }
    await reconcileUncertain(account, config, rows);
    const eligible = (await readQueue(account)).filter(
      (row) =>
        !row.sentAt &&
        !row.uncertain &&
        !row.remoteId &&
        !remoteTerminal(row.remoteStatus) &&
        row.origin === config.url &&
        row.nextAt <= Date.now() &&
        tweetIdentity(row.url),
    );
    const first = eligible[0];
    if (!first || account !== accountId()) return;
    const batch = eligible
      .filter((row) => row.channel === first.channel)
      .slice(0, 50);
    // Default routing must be pinned before replaying an ambiguous submission.
    if (!validRelayPreference(first.channel)) {
      await holdRows(
        account,
        batch,
        "Destino inválido. Informe um ID numérico ou use o padrão.",
        false,
        Date.now() + 60000,
      );
      return;
    }
    try {
      const response = await request(config, "/relay/queue", {
        destination: first.channel.trim() || undefined,
        items: batch.map((row) => ({ url: row.url, action: row.action })),
      });
      await applyRemoteJobs(account, config, matchAcceptance(batch, response));
      status.set(
        account,
        `${batch.length} itens reconciliados com a fila remota`,
      );
    } catch (error) {
      const rejected = error instanceof RelayHttpError && error.status === 422;
      const nextAt = relayRetryAt(error, first.attempts);
      await holdRows(
        account,
        batch,
        detail({ error: String(error) }, config.token),
        !first.channel.trim() && !(error instanceof RelayHttpError),
        nextAt,
        rejected,
      );
      if (!rejected) deferRelay(account, nextAt);
    }
  } catch (error) {
    status.set(account, String(error));
    deferRelay(account, Math.max(Date.now() + 60000, relayRetryAt(error, 0)));
  }
}

export function RelayPanel() {
  const rows = useRelayQueue();
  const [account, setAccount] = useState(accountId);
  const [config, setConfig] = useState(defaults);
  const [message, setMessage] = useState("");
  const [delivery, setDelivery] = useState("");
  const [capture, setCapture] = useState(lastCapture);
  const [stats, setStats] = useState({ likes: 0, bookmarks: 0, duplicates: 0 });
  const [connection, setConnection] = useState("Não verificada");
  const [channels, setChannels] = useState<RelayChannel[]>([]);
  const channelGeneration = useRef(0);
  const channelScopeRef = useRef("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [queueFilter, setQueueFilter] = useState("all");
  const [queueLimit, setQueueLimit] = useState(25);
  const [retryDraft, setRetryDraft] = useState<{
    id: string;
    url: string;
  } | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setAccount(accountId());
      setDelivery(status.get(account) ?? "");
      setCapture(lastCapture);
      setStats(
        timelineStats.get(
          JSON.stringify([account, config.url, config.channel]),
        ) ?? { likes: 0, bookmarks: 0, duplicates: 0 },
      );
    }, 1000);
    return () => window.clearInterval(timer);
  }, [account, config.url, config.channel]);

  useEffect(() => {
    let active = true;
    setReady(false);
    setRetryDraft(null);
    setConfig(defaults);
    setMessage("");
    setDelivery("");
    channelGeneration.current++;
    channelScopeRef.current = "";
    setChannels([]);
    setConnection("Não verificada");
    void load(account)
      .then((value) => {
        if (!active) return;
        setConfig(value);
        setReady(/^\d+$/.test(account));
      })
      .catch(() => {
        if (active) setMessage("Falha ao carregar configurações");
      });
    return () => {
      active = false;
    };
  }, [account]);

  const change = <K extends keyof Config>(key: K, value: Config[K]) => {
    setConfig((old) => ({ ...old, [key]: value }));
    if (
      ready &&
      account === accountId() &&
      [
        "enabled",
        "like",
        "retweet",
        "bookmark",
        "channel",
        "captureTimeline",
      ].includes(key)
    ) {
      void persistConfig(account, { [key]: value })
        .then(() => {
          setMessage("Preferência salva automaticamente");
          void drain(account);
        })
        .catch(() =>
          setMessage("Falha ao salvar preferência; tente novamente"),
        );
    }
    if (key === "url" || key === "token") {
      channelGeneration.current++;
      channelScopeRef.current = "";
      setConnection("Não verificada");
      setChannels([]);
    }
  };
  useEffect(() => {
    const generation = ++channelGeneration.current;
    channelScopeRef.current = "";

    if (!ready || !/^\d+$/.test(account)) return;

    let active = true;
    const current = () =>
      active &&
      generation === channelGeneration.current &&
      account === accountId();

    void (async () => {
      const scope = await relayChannelScope(account, config.url, config.token);

      if (!current()) return;
      channelScopeRef.current = scope;

      const key = "relay:channels:" + account;

      try {
        const raw = await channelGetValue(key, "");
        const cached = decodeRelayChannelCache(raw, scope);

        if (current() && cached !== undefined) {
          setChannels(cached);
        }
      } catch {
        // A storage failure must not block remote discovery.
      }

      await new Promise<void>((resolve) => {
        window.setTimeout(resolve, 450);
      });

      if (!current()) return;

      try {
        const next = await relayChannelStore.discover(scope, () =>
          request(config, "/channels"),
        );

        if (!current()) return;

        setChannels(next);
        setConnection("Conectado");

        await channelSetValue(key, encodeRelayChannelCache(scope, next));
      } catch {
        // Preserve the last valid snapshot.
      }
    })().catch(() => {});

    return () => {
      active = false;
    };
  }, [account, ready, config.url, config.token]);

  const run = async (save: boolean) => {
    if (busy || !ready) return;
    setBusy(true);
    setMessage("");
    try {
      if (account !== accountId()) throw Error("Conta alterada");
      if (!save) {
        const generation = ++channelGeneration.current;
        const current = () =>
          account === accountId() && generation === channelGeneration.current;

        const scope = await relayChannelScope(
          account,
          config.url,
          config.token,
        );

        if (!current()) return;

        channelScopeRef.current = scope;

        const next = await relayChannelStore.discover(
          scope,
          () => request(config, "/channels"),
          true,
        );

        if (!current()) return;

        setChannels(next);

        await Promise.resolve(
          channelSetValue(
            "relay:channels:" + account,
            encodeRelayChannelCache(scope, next),
          ),
        ).catch(() => {});

        if (current()) setConnection("Conectado");
      }
      if (save) {
        await persistConfig(account, config);
        setMessage(
          "Configurações salvas · " +
            (config.enabled ? "Relay ativo" : "Relay desativado"),
        );
        void drain(account);
      }
    } catch (error) {
      setConnection("Falha na conexão");
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const stateOf = (row: Delivery) => deliveryState(row, config.url);
  const queueGroups = {
    active: rows.filter((row) =>
      ["local", "accepted", "processing", "retry"].includes(stateOf(row)),
    ),
    attention: rows.filter((row) =>
      ["blocked", "failed", "uncertain"].includes(stateOf(row)),
    ),
    sent: rows.filter((row) => stateOf(row) === "sent"),
  };
  const visibleRows =
    queueFilter === "all"
      ? rows
      : (queueGroups[queueFilter as keyof typeof queueGroups] ?? rows);
  const labels = {
    sent: "Enviada",
    blocked: "Destino exige revisão",
    uncertain: "Entrega incerta",
    failed: "Falha definitiva",
    processing: "Processando",
    retry: "Aguardando nova tentativa",
    accepted: "Aceita pelo Relay",
    local: "Fila local",
  };

  const field = "xthree:min-h-11";
  const button = "xthree:min-h-11 xthree:font-semibold";

  return (
    <section className="x3-panel">
      <div className="xthree:flex xthree:items-center xthree:justify-between">
        <h3>Relay</h3>
        <p role="status" className="xthree:text-xs">
          {connection === "Conectado" ? "●" : "○"} {connection}
        </p>
      </div>
      <details className="xthree:rounded-xl xthree:border xthree:border-white/10 xthree:p-3">
        <summary className="xthree:cursor-pointer xthree:font-medium">
          Configurações · {config.enabled ? "Ativo" : "Desativado"}
        </summary>
        <div className="xthree:mt-2 xthree:flex xthree:flex-col xthree:gap-2">
          <FeatureToggle
            title="Ativar Relay"
            description="Enviar mídias pela intenção, mesmo sem confirmação do X"
            checked={config.enabled}
            onChange={(value) => change("enabled", value)}
          />
          <section className="xthree:flex xthree:flex-col xthree:gap-2 xthree:rounded-lg xthree:bg-white/5 xthree:p-2">
            <h3>Conexão</h3>
            <Input
              aria-label="URL do Relay"
              type="url"
              className={field}
              value={config.url}
              onChange={(e) => change("url", e.target.value)}
              placeholder={defaults.url}
            />
            <Input
              aria-label="Token Relay"
              type="password"
              autoComplete="off"
              className={field}
              value={config.token}
              onChange={(e) => change("token", e.target.value)}
              placeholder="Credencial privada"
            />
            <Button
              className={button}
              disabled={!ready || busy || !config.token.trim()}
              onClick={() => void run(false)}
            >
              {busy ? "Aguarde…" : "Verificar conexão"}
            </Button>
            <small>Canal de destino</small>
            <RelayChannelCombobox
              channels={channels}
              value={config.channel}
              onChange={(value) => change("channel", value)}
            />
            <small className="xthree:opacity-70">
              {config.channel.trim()
                ? "Destino personalizado"
                : "Usando o canal padrão do Relay"}
            </small>
          </section>
          <h3>Gatilhos de envio</h3>
          <FeatureToggle
            title="Curtir"
            description="Ao tentar curtir"
            checked={config.like}
            onChange={(value) => change("like", value)}
          />
          <FeatureToggle
            title="Repostar"
            description="Ao tentar repostar"
            checked={config.retweet}
            onChange={(value) => change("retweet", value)}
          />
          <FeatureToggle
            title="Salvar"
            description="Ao tentar salvar"
            checked={config.bookmark}
            onChange={(value) => change("bookmark", value)}
          />
          <Button
            className={button + " x3-button-primary"}
            disabled={!ready || busy}
            onClick={() => void run(true)}
          >
            Salvar configurações
          </Button>
        </div>
      </details>

      {!validRelayPreference(config.channel) && (
        <small role="status">
          Informe um ID numérico válido ou deixe vazio para usar o padrão.
        </small>
      )}
      <FeatureToggle
        title="Capturar ao navegar"
        description="Likes e bookmarks confirmados nas suas páginas"
        checked={config.captureTimeline}
        onChange={(value) => change("captureTimeline", value)}
      />
      <small role="status">
        {!config.enabled || !config.captureTimeline
          ? "Captura automática desativada"
          : !config.like && !config.bookmark
            ? "Ative os gatilhos de likes ou bookmarks"
            : "Captura habilitada · " + capture}
      </small>
      {config.enabled && config.captureTimeline && (
        <div
          className="xthree:flex xthree:flex-wrap xthree:gap-2 xthree:rounded-lg xthree:bg-white/5 xthree:p-2 xthree:text-xs xthree:tabular-nums"
          role="status"
        >
          <span>{stats.likes} likes</span>
          <span>{stats.bookmarks} bookmarks</span>
          <span>{stats.duplicates} duplicados ignorados</span>
        </div>
      )}
      <details className="xthree:rounded-lg xthree:bg-white/5 xthree:p-2">
        <summary className="xthree:cursor-pointer xthree:text-sm">
          Importação manual
        </summary>
        <RelayLikesPanel
          key={JSON.stringify([account, config.url, config.channel])}
          destination={JSON.stringify([config.url, config.channel])}
          account={account}
          enabled={
            ready &&
            config.enabled &&
            Boolean(config.token.trim()) &&
            validRelayPreference(config.channel) &&
            !busy
          }
          enqueue={(tweets) => enqueueRelayLikes(account, tweets, config)}
        />
      </details>
      <h3>Fila de entregas</h3>
      <div className="xthree:grid xthree:grid-cols-4 xthree:gap-1 xthree:rounded-xl xthree:bg-white/5 xthree:p-1">
        {[
          ["all", "Todas", rows.length],
          ["active", "Pendentes", queueGroups.active.length],
          ["attention", "Revisar", queueGroups.attention.length],
          ["sent", "Enviadas", queueGroups.sent.length],
        ].map(([id, label, count]) => (
          <Button
            key={id}
            type="button"
            aria-pressed={queueFilter === id}
            onClick={() => {
              setQueueFilter(String(id));
              setQueueLimit(25);
            }}
            variant={queueFilter === id ? "secondary" : "ghost"}
            className="xthree:!h-auto xthree:min-h-10 xthree:!flex xthree:flex-col xthree:justify-center xthree:gap-1 xthree:whitespace-normal xthree:px-1"
          >
            <strong className="xthree:text-base">{count}</strong>
            <small>{label}</small>
          </Button>
        ))}
      </div>
      {ready && rows.some((row) => resumableDelivery(row, config.url)) && (
        <div className="x3-actions">
          <Button
            className={button}
            onClick={() => {
              if (relayCooldown(account) > Date.now()) {
                setMessage(
                  "Fila aguardando o limite do Relay. Retomada automática em " +
                    new Date(relayCooldown(account)).toLocaleTimeString(),
                );
              } else {
                void drain(account);
                setMessage(
                  "Reconciliação solicitada. Horários de retry preservados.",
                );
              }
            }}
          >
            Reconciliar e retomar fila
          </Button>
        </div>
      )}
      {message && <Alert role="status">{message}</Alert>}
      {!visibleRows.length && (
        <small role="status">
          {rows.length ? "Nenhuma entrega neste filtro" : "Fila vazia"}
        </small>
      )}
      {[...visibleRows]
        .reverse()
        .slice(0, queueLimit)
        .map((row) => {
          const state = stateOf(row);
          return (
            <details
              key={row.id + ":" + row.createdAt}
              className="xthree:rounded-lg xthree:border xthree:border-white/10 xthree:p-2"
            >
              <summary className="xthree:cursor-pointer xthree:text-sm xthree:py-1">
                {
                  { like: "Curtida", retweet: "Repost", bookmark: "Salvo" }[
                    row.action
                  ]
                }{" "}
                <Badge variant={state === "failed" ? "destructive" : "outline"}>
                  {labels[state]}
                </Badge>
              </summary>
              <a
                className="xthree:block xthree:truncate xthree:py-2 xthree:text-sm"
                href={row.url}
                target="_blank"
                rel="noreferrer"
              >
                {row.url.replace(/^https:\/\//, "")}
              </a>
              <small>
                {row.attempts} tentativas ·{" "}
                {row.remoteDestination || row.channel || "Padrão do Relay"}
              </small>
              {row.error && <p role="status">{row.error}</p>}
              {state === "blocked" && (
                <small>
                  Destino original indisponível. Nenhum redirecionamento
                  automático.
                </small>
              )}
              {state === "failed" && (
                <small>
                  O servidor encerrou a entrega. Reenvio automático desativado.
                </small>
              )}
              {ready && canRetryResolver(row, config.url) && (
                <div className="xthree:flex xthree:flex-col xthree:gap-2">
                  {retryDraft?.id === row.id ? (
                    <>
                      <label className="xthree:text-xs">
                        Link do mesmo tweet, preferencialmente com o autor
                        <Input
                          aria-label="Link corrigido do tweet"
                          type="url"
                          className={field}
                          value={retryDraft.url}
                          onChange={(event) =>
                            setRetryDraft({
                              id: row.id,
                              url: event.target.value,
                            })
                          }
                        />
                      </label>
                      {!sameRelayTweet(row.url, retryDraft.url) && (
                        <small role="alert">
                          O link precisa corresponder ao mesmo tweet.
                        </small>
                      )}
                      <div className="xthree:flex xthree:gap-2">
                        <Button
                          variant="ghost"
                          disabled={busy}
                          onClick={() => setRetryDraft(null)}
                        >
                          Cancelar
                        </Button>
                        <Button
                          className={button}
                          disabled={
                            busy || !sameRelayTweet(row.url, retryDraft.url)
                          }
                          onClick={async () => {
                            if (busy) return;
                            setBusy(true);
                            try {
                              await retryResolverDelivery(
                                account,
                                row.id,
                                retryDraft.url,
                              );
                              setRetryDraft(null);
                              setMessage("Reprocessamento solicitado.");
                            } catch (error) {
                              setMessage(String(error));
                            } finally {
                              setBusy(false);
                            }
                          }}
                        >
                          Confirmar reprocessamento
                        </Button>
                      </div>
                    </>
                  ) : (
                    <Button
                      className={button}
                      disabled={busy}
                      onClick={() =>
                        setRetryDraft({
                          id: row.id,
                          url: recoveryPermalink(row.url),
                        })
                      }
                    >
                      Reprocessar entrega
                    </Button>
                  )}
                </div>
              )}
              {state === "uncertain" && (
                <small>Aguardando confirmação, sem reenviar a mídia.</small>
              )}
              {resumableDelivery(row, config.url) && (
                <small>
                  Próxima verificação: {new Date(row.nextAt).toLocaleString()}
                </small>
              )}
              {!row.sentAt &&
                row.origin === config.url &&
                ((row.remoteId && !remoteTerminal(row.remoteStatus)) ||
                  (row.uncertain && validRelayDestination(row.channel))) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={!ready || busy || row.nextAt > Date.now()}
                    onClick={() => {
                      setBusy(true);
                      void reconcileDelivery(account, row.id)
                        .then(() => setMessage("Entrega verificada"))
                        .catch((error) => setMessage(String(error)))
                        .finally(() => setBusy(false));
                    }}
                  >
                    Verificar entrega
                  </Button>
                )}
              {row.sentAt && (
                <small>
                  Confirmada: {new Date(row.sentAt).toLocaleString()}
                </small>
              )}
            </details>
          );
        })}
      {visibleRows.length > queueLimit && (
        <Button variant="ghost" onClick={() => setQueueLimit((n) => n + 25)}>
          Mostrar mais ({visibleRows.length - queueLimit} restantes)
        </Button>
      )}
      <details className="xthree:rounded-xl xthree:border xthree:border-white/10 xthree:p-3">
        <summary className="xthree:cursor-pointer xthree:font-medium">
          Atividade desta sessão
        </summary>
        <p>Última ação capturada: {capture}</p>
        {!ready && (
          <p>Conta X não identificada ou configurações ainda não carregadas.</p>
        )}
        <p role="status">{delivery || "Nenhum envio nesta sessão"}</p>
      </details>
    </section>
  );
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
