import { accountId } from "./list-cache";

export type SocialAction =
  | {
      action:
        | "like"
        | "unlike"
        | "retweet"
        | "unretweet"
        | "bookmark"
        | "unbookmark";
      tweetId: string;
    }
  | {
      action: "add-to-list" | "remove-from-list";
      listId: string;
      userId: string;
    };

export const SOCIAL_EVENT = "x3:social-action";

type ConfirmedAction = SocialAction & {
  url: string;
  version: 1;
  status: "confirmed";
  timestamp: number;
};
const recent = new Map<string, number>();
const listeners = new Set<(event: ConfirmedAction) => void>();

export function listRevision(owner: string, listId: string) {
  return localStorage.getItem("x3:list-revision:" + owner + ":" + listId);
}

export function subscribeSocialActions(
  listener: (event: ConfirmedAction) => void,
) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitSocialAction(action: SocialAction) {
  const now = Date.now();
  const key =
    "tweetId" in action
      ? action.action + ":" + action.tweetId
      : action.action + ":" + action.listId + ":" + action.userId;
  for (const [id, timestamp] of recent) {
    if (now - timestamp > 1500) recent.delete(id);
  }
  if ("listId" in action) {
    const owner = accountId();
    if (owner) {
      localStorage.setItem(
        "x3:list-revision:" + owner + ":" + action.listId,
        crypto.randomUUID(),
      );
    }
  }
  if (recent.has(key)) return;
  recent.set(key, now);
  const urls =
    "tweetId" in action
      ? { url: "https://x.com/i/web/status/" + action.tweetId }
      : {
          url: "https://x.com/i/user/" + action.userId,
          userUrl: "https://x.com/i/user/" + action.userId,
          listUrl: "https://x.com/i/lists/" + action.listId,
        };
  const detail = {
    ...action,
    ...urls,
    version: 1 as const,
    status: "confirmed" as const,
    timestamp: Date.now(),
  };
  for (const listener of listeners) {
    try {
      listener(detail);
    } catch {}
  }
  window.dispatchEvent(new CustomEvent(SOCIAL_EVENT, { detail }));
  window.dispatchEvent(new CustomEvent("x3:" + action.action, { detail }));
}

type RelayIntent = {
  action: "like" | "retweet" | "bookmark";
  tweetId: string;
  account: string;
  url: string;
};

const recentIntents = new Map<string, number>();
const INTENT_WINDOW_MS = 1500;

const intentListeners = new Set<(event: RelayIntent) => void>();

export function subscribeRelayIntents(listener: (event: RelayIntent) => void) {
  intentListeners.add(listener);
  return () => {
    intentListeners.delete(listener);
  };
}

export function relayPermalink(tweetId: string) {
  for (const link of document.querySelectorAll<HTMLAnchorElement>(
    'article[data-testid="tweet"] a[href*="/status/"]:has(time)',
  )) {
    const match = /^\/([A-Za-z0-9_]{1,15})\/status\/(\d+)\/?$/.exec(
      link.pathname,
    );
    if (match?.[2] === tweetId && match[1].toLowerCase() !== "i") {
      return "https://x.com/" + match[1] + "/status/" + tweetId;
    }
  }
  return "https://x.com/i/web/status/" + tweetId;
}

export function emitRelayIntent(action: SocialAction) {
  if (
    !("tweetId" in action) ||
    (action.action !== "like" &&
      action.action !== "retweet" &&
      action.action !== "bookmark")
  )
    return;
  const account = accountId();
  if (!/^\d+$/.test(account) || !/^\d+$/.test(action.tweetId)) return;
  const now = Date.now();

  for (const [key, timestamp] of recentIntents) {
    if (now - timestamp >= INTENT_WINDOW_MS) {
      recentIntents.delete(key);
    }
  }

  const key = `${account}:${action.action}:${action.tweetId}`;

  if (recentIntents.has(key)) return;
  if (intentListeners.size === 0) return;

  recentIntents.set(key, now);

  const event: RelayIntent = {
    action: action.action,
    tweetId: action.tweetId,
    account,
    url: relayPermalink(action.tweetId),
  };
  for (const listener of intentListeners) {
    try {
      listener(event);
    } catch {}
  }
}
