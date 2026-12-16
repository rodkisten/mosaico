import { accountId, read, save, type List, type Member } from './list-cache';
import { timelineUrl } from './timeline';
import { debug } from './debug';

type Confirmed = Record<string, { handle: string; userId: string; listId: string }>;
let generation = 0;

export async function rememberMembership(account: string, handle: string, userId: string, listId: string) {
  await navigator.locks.request('x3:profile-membership:' + account, async () => {
    const rows = await read<Confirmed>('confirmed-memberships', {}, account);
    rows[listId + ':' + userId] = { handle, userId, listId };
    await save('confirmed-memberships', rows, account);
  });
  document.dispatchEvent(new Event('x3:membership-changed'));
}

export async function reconcileProfileLists(enabled: boolean, native: boolean) {
  const ticket = ++generation;
  const account = accountId();
  const handle = location.pathname.match(/^\/([a-z0-9_]{1,15})(?:\/(?:media|with_replies|highlights|articles))?\/?$/i)?.[1];
  const anchor = document.querySelector('[data-testid="primaryColumn"] [data-testid="UserName"]');
  const existing = document.querySelector('[data-x3-profile-lists]');
  if (!enabled || !account || !handle || !anchor || anchor.closest('article')) {
    existing?.remove();
    return;
  }
  try {
    const [lists, members, confirmed] = await Promise.all([
      read<List[]>('lists', [], account),
      read<Member[]>('members', [], account),
      read<Confirmed>('confirmed-memberships', {}, account),
    ]);
    if (ticket !== generation || account !== accountId() || !anchor.isConnected) return;
    const matches = [...members, ...Object.values(confirmed)].filter(m => m.handle.toLowerCase() === handle.toLowerCase());
    const ids = new Set(matches.map(m => m.listId));
    const rows = lists.filter(l => ids.has(l.id) && l.ownership === 'owned' && /^\d+$/.test(l.id));
    const signature = JSON.stringify([account, handle, native, rows.map(l => [l.id,l.name])]);
    if (existing?.getAttribute('data-signature') === signature && existing.previousElementSibling === anchor) return;
    existing?.remove();
    if (!rows.length) return;
    const root = document.createElement('div');
    root.dataset.x3ProfileLists = '';
    root.dataset.signature = signature;
    root.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;padding:8px 0';
    root.setAttribute('aria-label', 'Listas conhecidas do perfil (cache local)');
    for (const row of rows) {
      const a = document.createElement('a');
      a.href = native ? '/i/lists/' + row.id : timelineUrl(row.id);
      a.textContent = row.name;
      a.title = 'Lista conhecida no cache local';
      a.style.cssText = 'border:1px solid #1d9bf066;border-radius:999px;padding:5px 10px;color:#1d9bf0;font-size:12px;text-decoration:none';
      a.addEventListener('click', e => { if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) { e.preventDefault(); e.stopPropagation(); location.assign(a.href); } });
      root.append(a);
    }
    anchor.after(root);
  } catch (error) {
    debug('profile-lists', 'error', 'cache', String(error));
  }
}
