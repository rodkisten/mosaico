import { X_SELECTORS } from "./x-selectors";
import { setRepost } from "./list-api";
import { debug } from "./debug";
import { accountId } from "./list-cache";
import { resolveIntentTweetId } from "./tweet-identity";

export function installQuickRepost() {
  const pending = new Map<string, AbortController>();
  function onClick(event: MouseEvent) {
    if (
      !event.isTrusted ||
      event.button !== 0 ||
      event.altKey ||
      event.shiftKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return;
    const button = event
      .composedPath()
      .find(
        (element): element is HTMLElement =>
          element instanceof HTMLElement &&
          element.matches(X_SELECTORS.repost + ", " + X_SELECTORS.undoRepost),
      );
    if (!button || button.matches(':disabled, [aria-disabled="true"]')) return;
    const id = resolveIntentTweetId(button);
    const account = accountId();

    if (!id || !/^\d+$/.test(account)) return;

    const key = `${account}:${id}`;

    const isCurrent = () =>
      accountId() === account &&
      button.isConnected &&
      resolveIntentTweetId(button) === id;

    event.preventDefault();
    event.stopImmediatePropagation();
    if (pending.has(key)) return;
    const repost = button.matches(X_SELECTORS.repost);
    const controller = new AbortController();
    pending.set(key, controller);

    button.querySelector("[data-x3-repost-error]")?.remove();
    button.removeAttribute("title");
    const previousBusy = button.getAttribute("aria-busy");

    const busyToken = crypto.randomUUID();

    button.dataset.x3RepostPending = busyToken;
    button.setAttribute("aria-busy", "true");
    void setRepost(
      id,
      repost,
      AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
    )
      .then(() => {
        debug(
          "repost",
          "ok",
          id,
          repost ? "Repost confirmado" : "Repost removido",
        );
        if (!isCurrent()) return;

        if (button.dataset.testid)
          button.dataset.testid = repost ? "unretweet" : "retweet";
        button.setAttribute("aria-pressed", String(repost));
        const label = button.getAttribute("aria-label") ?? "";
        const count = label.match(/^(\d+) reposts?\./)?.[1];
        if (count !== undefined) {
          const next = Math.max(0, Number(count) + (repost ? 1 : -1));
          button.setAttribute(
            "aria-label",
            next + " reposts. " + (repost ? "Repostado" : "Repost"),
          );
        } else {
          button.setAttribute(
            "aria-label",
            repost ? "Desfazer repost" : "Repostar",
          );
        }
      })
      .catch((error: unknown) => {
        debug("repost", "error", id, String(error));
        if (!isCurrent()) return;

        const detail = error instanceof Error ? error.message : String(error);
        const message = detail + ". Atualize o tweet antes de repetir.";
        button.setAttribute("title", message);
        const badge = document.createElement("span");
        badge.dataset.x3RepostError = "true";
        badge.setAttribute("role", "status");
        badge.setAttribute("aria-label", message);
        badge.textContent = "!";
        badge.className =
          "pointer-events-none inline-grid h-4 min-w-4 place-items-center rounded-full bg-[#f4212e] text-[11px] font-bold text-white";
        button.append(badge);
        window.setTimeout(() => badge.remove(), 15000);
      })
      .finally(() => {
        pending.delete(key);
        if (button.dataset.x3RepostPending === busyToken) {
          delete button.dataset.x3RepostPending;

          if (previousBusy === null) {
            button.removeAttribute("aria-busy");
          } else {
            button.setAttribute("aria-busy", previousBusy);
          }
        }
      });
  }
  document.addEventListener("click", onClick, true);
  return () => {
    document.removeEventListener("click", onClick, true);
    for (const controller of pending.values()) controller.abort();
    pending.clear();
  };
}
