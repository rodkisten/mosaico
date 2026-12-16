/** Confirm only the native menu created by a trusted user tap. */
export function installQuickRepost() {
  let stopPending: () => void = () => {};
  let active = false;
  function onClick(event: MouseEvent) {
    if (!event.isTrusted) return;
    if (active) {
      stopPending();
      return;
    }
    const button =
      event.target instanceof Element
        ? event.target.closest<HTMLElement>('[data-testid="retweet"]')
        : null;
    if (
      !button ||
      !button.closest('article') ||
      event.altKey ||
      event.shiftKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return;
    const selector = '[data-testid="retweetConfirm"]';
    const existing = new Set(document.querySelectorAll(selector));
    if ([...existing].some((e) => e.getClientRects().length > 0)) return;
    active = true;
    let timer: number;
    let frame = 0;
    const route = location.href;
    const observer = new MutationObserver(confirm);
    function stop() {
      observer.disconnect();
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      active = false;
    }
    function confirm() {
      if (!active) return;
      if (location.href !== route || !button?.isConnected) {
        stop();
        return;
      }
      const matches = [...document.querySelectorAll<HTMLElement>(selector)].filter(
        (e) =>
          e.getClientRects().length > 0 &&
          !e.closest('[aria-hidden="true"], [inert]') &&
          !e.matches('[aria-disabled="true"], :disabled'),
      );
      if (matches.length !== 1) return;
      stop();
      matches[0].click();
    }
    stopPending = stop;
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'hidden', 'aria-hidden', 'role', 'data-testid'],
    });
    timer = window.setTimeout(stop, 2500);
    function poll() {
      confirm();
      if (active) frame = requestAnimationFrame(poll);
    }
    frame = requestAnimationFrame(poll);
  }
  document.addEventListener('click', onClick, true);
  return () => {
    stopPending();
    document.removeEventListener('click', onClick, true);
  };
}
