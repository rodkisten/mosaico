import { setRepost } from './list-api';
import { debug } from './debug';

export function installQuickRepost() {
  const pending = new Map<string, AbortController>();
  function onClick(event: MouseEvent) {
    if (
      !event.isTrusted ||
      event.button !== 0 ||
      event.altKey ||
      event.shiftKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return;
    const button = event
      .composedPath()
      .find(
        (element): element is HTMLElement =>
          element instanceof HTMLElement &&
          element.matches('[data-testid="retweet"], [data-testid="unretweet"]'),
      );
    if (!button || button.matches(':disabled, [aria-disabled="true"]')) return;
    const article = button.closest('article');
    const link = article?.querySelector<HTMLAnchorElement>('a[href*="/status/"]:has(time)');
    const id = link?.pathname.match(/\/status\/(\d+)(?:\/|$)/)?.[1];
    if (!id) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (pending.has(id)) return;
    const repost = button.dataset.testid === 'retweet';
    const controller = new AbortController();
    pending.set(id, controller);
    button.setAttribute('aria-busy', 'true');
    void setRepost(id, repost, AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]))
      .then(() => {
        debug('repost', 'ok', id, repost ? 'Repost confirmado' : 'Repost removido');
        button.dataset.testid = repost ? 'unretweet' : 'retweet';
        button.setAttribute('aria-label', repost ? 'Desfazer repost' : 'Repostar');
      })
      .catch((error: unknown) => {
        debug('repost', 'error', id, String(error));
        window.alert('Não foi possível confirmar a operação. Atualize o tweet antes de repetir.');
      })
      .finally(() => {
        pending.delete(id);
        button.removeAttribute('aria-busy');
      });
  }
  document.addEventListener('click', onClick, true);
  return () => {
    document.removeEventListener('click', onClick, true);
    for (const controller of pending.values()) controller.abort();
    pending.clear();
  };
}
