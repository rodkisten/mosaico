import { scan } from './debug';
import { postTargets } from './x-layout';
export function quickAddTargets() {
  const targets: { target: Element; handle: string }[] = [];
  const reserved =
    /^(home|explore|search|i|messages|notifications|settings|lists|compose|login|signup|bookmarks|premium|communities|jobs)$/i;
  function mount(target: Element, handle: string) {
    if (/^[a-zA-Z0-9_]{1,15}$/.test(handle) && !reserved.test(handle))
      targets.push({ target, handle });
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
        break;
      }
    }
  }
  for (const { target, handle } of postTargets()) mount(target, handle);
  return targets;
}
