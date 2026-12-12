import { debug, scan } from './debug';
import { accountId, read, save } from './list-cache';
import { ownedLists, resolveUser, addMember } from './list-api';
export function reconcileQuickAdd(
  enabled: boolean,
  open: (handle: string) => void,
  recentEnabled: boolean,
) {
  if (!enabled) {
    document.querySelectorAll('[data-x3-add],[data-x3-recent]').forEach((e) => e.remove());
    return;
  }
  const reserved =
    /^(home|explore|search|i|messages|notifications|settings|lists|compose|login|signup|bookmarks|premium|communities|jobs)$/i;
  function mount(target: Element, handle: string) {
    if (!/^[a-zA-Z0-9_]{1,15}$/.test(handle) || reserved.test(handle)) return;
    const existing = target.querySelector<HTMLButtonElement>('[data-x3-add]');
    if (existing?.dataset.x3Add === handle && existing.dataset.recent === String(recentEnabled))
      return;
    existing?.remove();
    target.querySelector('[data-x3-recent]')?.remove();
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.x3Add = handle;
    button.dataset.recent = String(recentEnabled);
    button.setAttribute('aria-label', 'Adicionar @' + handle + ' a listas');
    button.title = 'Adicionar a listas';
    button.style.cssText =
      'display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:999px;background:transparent;color:inherit;cursor:pointer;padding:8px';
    button.innerHTML =
      '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 6h12M4 12h9M4 18h9M19 10v8m-4-4h8"/></svg>';
    button.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      open(handle);
    });
    target.append(button);
    if (recentEnabled) {
      const quick = button.cloneNode(false) as HTMLButtonElement;
      delete quick.dataset.x3Add;
      quick.dataset.x3Recent = '';
      quick.textContent = '＋';
      quick.title = 'Adicionar à última lista';
      quick.setAttribute('aria-label', quick.title);
      quick.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (quick.disabled) return;
        quick.disabled = true;
        const account = accountId();
        try {
          const id = await read('recent-list', '');
          if (!id) {
            open(handle);
            return;
          }
          const signal = AbortSignal.timeout(60000);
          const own = await ownedLists(signal);
          if (account !== accountId() || !own.some((l) => l.id === id))
            throw Error('Lista não confirmada');
          const user = await resolveUser(handle, signal);
          if (account !== accountId()) throw Error('Conta alterada');
          await addMember(id, user, signal);
          await save('recent-list', id);
          quick.textContent = '✓';
          quick.title = 'Inclusão confirmada';
        } catch (e) {
          debug('recent-add', 'error', 'addMember', String(e));
          quick.textContent = '!';
          quick.title = String(e);
          quick.setAttribute('aria-label', String(e));
        } finally {
          quick.disabled = false;
        }
      });
      target.append(quick);
    }
  }
  const profile = location.pathname.match(
    /^\/([a-zA-Z0-9_]{1,15})(?:\/(?:media|with_replies|highlights))?\/?$/,
  )?.[1];
  if (profile && !reserved.test(profile)) {
    const selectors = [
      'main [role="button"][aria-label^="Follow"]',
      'main button[aria-label^="Seguir"]',
      'main button[aria-label^="Following"]',
      'main [role="button"][aria-label="More user actions"]',
      '[data-testid="UserName"]',
      '[data-testid="userActions"]',
      '[data-testid="placementTracking"] [data-testid="userActions"]',
      '[data-testid="primaryColumn"] [data-testid$="-follow"]',
      '[data-testid="primaryColumn"] [data-testid$="-unfollow"]',
    ];
    for (const selector of selectors) {
      const name = scan(document, 'profile-add', selector).find(
        (e) => !e.closest('article') && !e.closest('[data-testid="UserCell"]'),
      );
      if (!name) continue;
      const target = /follow|seguir|userActions|user actions/i.test(selector)
        ? name.parentElement
        : name;
      if (target) {
        mount(target, profile);
        debug('profile-add', 'ok', selector, 'mounted');
        break;
      }
    }
  }
  for (const tweet of document.querySelectorAll('article[data-testid="tweet"]')) {
    const author = tweet.querySelector('[data-testid="User-Name"]');
    const link = author?.querySelector<HTMLAnchorElement>('a[href]');
    const handle = link?.pathname.match(/^\/([a-zA-Z0-9_]{1,15})$/)?.[1];
    const group = tweet.querySelector('[role="group"]');
    if (handle && group) mount(group, handle);
  }
}
