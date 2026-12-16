import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export function NativePortal({
  enabled,
  selector,
  name,
  children,
}: {
  enabled: boolean;
  selector: string;
  name: string;
  children: ReactNode;
}) {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!enabled) {
      setTarget(null);
      return;
    }
    let host: HTMLElement | null = null;
    let frame = 0;
    const reconcile = () => {
      frame = 0;
      const anchor = document.querySelector(selector);
      if (!anchor) {
        host?.remove();
        host = null;
        setTarget(null);
        return;
      }
      if (host?.isConnected && host.previousElementSibling === anchor) return;
      host?.remove();
      // Only the foreign DOM mount point is imperative. All UI is React.
      host = document.createElement('div');
      host.dataset.x3Portal = name;
      anchor.after(host);
      setTarget(host);
    };
    const observer = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(reconcile);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    reconcile();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      host?.remove();
      setTarget(null);
    };
  }, [enabled, selector, name]);
  return enabled && target ? createPortal(children, target) : null;
}

export function useNativeLocation() {
  const snapshot = () => location.pathname + location.search;
  const [url, setUrl] = useState(snapshot);
  useEffect(() => {
    const update = () => setUrl(snapshot());
    const timer = window.setInterval(update, 500);
    window.addEventListener('popstate', update);
    return () => {
      clearInterval(timer);
      window.removeEventListener('popstate', update);
    };
  }, []);
  return url;
}
