import { useSyncExternalStore } from 'react';

export type ShellTab = 'settings' | 'lists' | 'debug' | 'search';

export type ShellRoute = {
  tab: ShellTab;
  listId: string;
};

const initial: ShellRoute = {
  tab: 'settings',
  listId: '',
};

const listeners = new Set<() => void>();

function normalize(value: unknown): ShellRoute {
  if (!value || typeof value !== 'object') return initial;
  const route = value as Partial<ShellRoute>;

  return {
    tab: ['settings', 'lists', 'debug', 'search'].includes(route.tab ?? '')
      ? route.tab!
      : 'settings',
    listId: typeof route.listId === 'string' && /^\d+$/.test(route.listId) ? route.listId : '',
  };
}

function restore(): ShellRoute {
  try {
    return normalize(JSON.parse(sessionStorage.getItem('x3:shell-route') ?? 'null'));
  } catch {
    return initial;
  }
}

let current = history.state?.__x3 ? normalize(history.state.__x3) : restore();

function persist() {
  try {
    sessionStorage.setItem('x3:shell-route', JSON.stringify(current));
  } catch {}
}

function emit() {
  for (const listener of listeners) listener();
}

window.addEventListener('popstate', () => {
  if (!history.state?.__x3) return;
  current = normalize(history.state.__x3);
  persist();
  emit();
});

export function navigateShell(patch: Partial<ShellRoute>) {
  const next = normalize({ ...current, ...patch });

  if (next.tab === current.tab && next.listId === current.listId) return;

  history.pushState({ ...(history.state ?? {}), __x3: next }, '');

  current = next;
  persist();
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useShellRoute() {
  return useSyncExternalStore(subscribe, () => current);
}
