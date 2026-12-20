export function openXNative(native: string, web: string) {
  if (!/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
    window.location.assign(web);
    return;
  }

  const cleanup = () => {
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", cleanup);
  };
  const onVisibility = () => {
    if (document.hidden) cleanup();
  };
  const timer = window.setTimeout(() => {
    cleanup();
    if (!document.hidden) window.location.assign(web);
  }, 1500);

  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", cleanup);
  try {
    window.location.assign(native);
  } catch {
    cleanup();
    window.location.assign(web);
  }
}
