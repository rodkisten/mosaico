export type SocialAction =
  | { action: 'like' | 'unlike' | 'retweet' | 'unretweet'; tweetId: string }
  | { action: 'add-to-list' | 'remove-from-list'; listId: string; userId: string };

export const SOCIAL_EVENT = 'x3:social-action';

export function emitSocialAction(action: SocialAction) {
  const detail = { ...action, version: 1, status: 'confirmed', timestamp: Date.now() };
  window.dispatchEvent(new CustomEvent(SOCIAL_EVENT, { detail }));
  window.dispatchEvent(new CustomEvent('x3:' + action.action, { detail }));
}
