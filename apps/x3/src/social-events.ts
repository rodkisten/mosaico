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
