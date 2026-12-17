/** Confirm only a native repost menu opened by a trusted user action. */
export function installQuickRepost() {
  const selector = '[data-testid="retweetConfirm"]';
  let stopPending: (() => void) | undefined;

  function visible(element: HTMLElement) {
    return (
      element.getClientRects().length > 0 &&
      !element.closest('[aria-hidden="true"], [inert]') &&
      !element.matches('[aria-disabled="true"], :disabled') &&
      getComputedStyle(element).visibility !== 'hidden'
    );
  }

  function onClick(event: MouseEvent) {
    if (!event.isTrusted) return;
    stopPending?.();

    const button = event
      .composedPath()
      .find(
        (element): element is HTMLElement =>
          element instanceof HTMLElement && element.matches('[data-testid="retweet"]'),
      );

    if (
      !button ||
      !visible(button) ||
      event.altKey ||
      event.shiftKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return;

    const existing = new Set([...document.querySelectorAll<HTMLElement>(selector)].filter(visible));
    if (existing.size) return;

    const route = location.href;
    let active = true;
    let frame = 0;
    let timer = 0;
    const observer = new MutationObserver(confirm);

    function stop() {
      active = false;
      observer.disconnect();
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      if (stopPending === stop) stopPending = undefined;
    }

    function confirm() {
      if (!active) return;
      if (location.href !== route) {
        stop();
        return;
      }

      const matches = [...document.querySelectorAll<HTMLElement>(selector)].filter(
        (element) => !existing.has(element) && visible(element),
      );

      if (matches.length !== 1) return;
      const target = matches[0];
      if (!target.closest('[role="menu"], [role="menuitem"], [data-testid="Dropdown"]')) {
        return;
      }

      stop();
      target.click();
    }

    stopPending = stop;
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [
        'class',
        'style',
        'hidden',
        'aria-hidden',
        'aria-disabled',
        'role',
        'data-testid',
        'inert',
      ],
    });
    timer = window.setTimeout(stop, 5000);

    function poll() {
      confirm();
      if (active) frame = requestAnimationFrame(poll);
    }

    frame = requestAnimationFrame(poll);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') stopPending?.();
  }

  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKeyDown, true);

  return () => {
    stopPending?.();
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('keydown', onKeyDown, true);
  };
}
