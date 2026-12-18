export function profileHandle(root: Document = document): string | undefined {
  const selectors = [
    'a[data-testid="AppTabBar_Profile_Link"]',
    'nav a[aria-label="Perfil"]',
    'nav a[aria-label="Profile"]',
    'header a[aria-label="Perfil"]',
    'header a[aria-label="Profile"]',
  ];

  const candidates = new Map<string, string>();

  for (const selector of selectors) {
    for (const anchor of root.querySelectorAll<HTMLAnchorElement>(selector)) {
      if (anchor.origin !== root.location.origin) continue;

      const handle = anchor.pathname.match(/^\/([A-Za-z0-9_]{1,15})\/?$/)?.[1];

      if (handle) candidates.set(handle.toLowerCase(), handle);
    }
  }

  if (!candidates.size) {
    for (const nav of root.querySelectorAll('nav:has(a[href="/home"])')) {
      for (const link of nav.querySelectorAll<HTMLAnchorElement>(
        'a[href]:has(img[src*="profile_images"])',
      )) {
        const handle = link.pathname.match(/^\/([A-Za-z0-9_]{1,15})\/?$/)?.[1];
        if (link.origin === root.location.origin && handle)
          candidates.set(handle.toLowerCase(), handle);
      }
    }
  }
  return candidates.size === 1 ? candidates.values().next().value : undefined;
}

export function profileListsPath(root: Document = document): string {
  const handle = profileHandle(root);
  return handle ? '/' + handle + '/lists' : '/i/lists';
}
