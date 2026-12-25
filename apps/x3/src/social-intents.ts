import { debug } from "./debug";
import { X_SELECTORS } from "./x-selectors";
import { resolveIntentTweetId } from "./tweet-identity";

type IntentAction = "like" | "retweet" | "bookmark";

const bookmarkSelector = '[data-testid="bookmark"]';

const selector = [X_SELECTORS.like, X_SELECTORS.repost, bookmarkSelector].join(
  ", ",
);

function resolveAction(button: HTMLElement): IntentAction | undefined {
  if (button.matches(X_SELECTORS.like)) {
    return "like";
  }

  if (button.matches(X_SELECTORS.repost)) {
    return "retweet";
  }

  if (button.matches(bookmarkSelector)) {
    return "bookmark";
  }
}

export function installSocialIntents() {
  function onClick(event: MouseEvent) {
    if (
      !event.isTrusted ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    ) {
      return;
    }

    const button = event
      .composedPath()
      .find(
        (element): element is HTMLElement =>
          element instanceof HTMLElement && element.matches(selector),
      );

    if (
      !button ||
      button.closest("#x3-root") ||
      button.closest("[data-x3-portal]") ||
      button.matches(':disabled,[aria-disabled="true"],[aria-busy="true"]')
    ) {
      return;
    }

    const action = resolveAction(button);

    if (!action) return;

    // Opening the native repost menu is not a repost.
    // Quick Repost emits its own intent when enabled.
    // Native confirmations remain handled by network.ts.
    if (action === "retweet") return;

    const tweetId = resolveIntentTweetId(button);

    if (!tweetId) return;

    // Relay dispatch belongs to confirmed network responses.
    debug("social-intent", "attempt", action, tweetId);
  }

  window.addEventListener("click", onClick, true);

  return () => {
    window.removeEventListener("click", onClick, true);
  };
}
