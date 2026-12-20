import { debug } from "./debug.ts";

export function nativePath(value: string, origin: string): string {
  const url = new URL(value, origin);

  if (url.protocol === "twitter:" && !url.username && !url.password) {
    return url.href;
  }

  if (
    url.origin !== origin ||
    url.username ||
    url.password ||
    !["https:", "http:"].includes(url.protocol)
  ) {
    throw Error("Destino nativo inválido");
  }

  return url.pathname + url.search + url.hash;
}

// Native router experiment retained below for reference.
// React internals were unstable and navigation failed in the live X client.
// Use browser navigation; shell state is restored separately after reload.
export async function navigateNative(value: string): Promise<void> {
  const path = nativePath(value, location.origin);
  if (path === location.pathname + location.search + location.hash) return;
  debug("navigation", "attempt", "location.assign");
  location.assign(path);
}

/*
type NativeRouter = {
  navigate: (options: { href: string }) => Promise<unknown>;
  buildLocation: (...args: unknown[]) => unknown;
  history: {
    push: (...args: unknown[]) => unknown;
  };
};

function asRouter(value: unknown): NativeRouter | undefined {
  if (!value || typeof value !== 'object') return;

  const router = value as Partial<NativeRouter>;

  if (
    typeof router.navigate === 'function' &&
    typeof router.buildLocation === 'function' &&
    typeof router.history?.push === 'function'
  )
    return router as NativeRouter;
}

function findNativeRouter(): NativeRouter | undefined {
  const anchor = document.querySelector('main a, nav a');
  if (!anchor) return;

  const key = Object.keys(anchor).find((key) => key.startsWith('__reactFiber$'));

  if (!key) return;

  let fiber = Reflect.get(anchor, key);

  for (let depth = 0; fiber && depth < 160; depth++, fiber = fiber.return) {
    const props = fiber.memoizedProps;

    for (const value of [props?.router, props?.value, props?.value?.router]) {
      const router = asRouter(value);
      if (router) return router;
    }

    let dependency = fiber.dependencies?.firstContext;

    for (let i = 0; dependency && i < 32; i++, dependency = dependency.next) {
      const value = dependency.memoizedValue;
      const router = asRouter(value) || asRouter(value?.router);
      if (router) return router;
    }
  }
}

function findNativeLink(path: string): HTMLAnchorElement | undefined {
  return [
    ...document.querySelectorAll<HTMLAnchorElement>('main a[href], nav a[href], header a[href]'),
  ].find((anchor) => {
    if (anchor.closest('#x3-root')) return false;
    if (anchor.target && anchor.target !== '_self') return false;

    try {
      if (nativePath(anchor.href, location.origin) !== path) return false;
    } catch {
      return false;
    }

    const key = Object.keys(anchor).find((key) => key.startsWith('__reactProps$'));

    return !!key && typeof Reflect.get(anchor, key)?.onClick === 'function';
  });
}

export async function navigateNative(value: string): Promise<void> {
  const path = nativePath(value, location.origin);

  if (path === location.pathname + location.search + location.hash) return;

  const router = findNativeRouter();

  if (router) {
    debug('navigation', 'attempt', 'TanStack Router');
    await router.navigate({ href: path });
    return;
  }

  const link = findNativeLink(path);

  if (link) {
    debug('navigation', 'attempt', 'native React link');

    let intercepted = false;

    const guard = (event: MouseEvent) => {
      intercepted = event.defaultPrevented;
      event.preventDefault();
    };

    window.addEventListener('click', guard, { once: true });

    try {
      link.click();
    } finally {
      window.removeEventListener('click', guard);
    }

    if (!intercepted) {
      throw Error('O router nativo não confirmou a navegação');
    }

    return;
  }

  throw Error('Router nativo indisponível. Navegação preservada sem reload.');
}

*/
