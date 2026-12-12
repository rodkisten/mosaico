import { installNetwork } from './network';
import { SearchPanel } from './SearchPanel';
import { inspectNext } from './inspector';
import { DebugPanel } from './DebugPanel';
import { debug, guarded, installDebug } from './debug';
import { QuickAddPanel } from './QuickAddPanel';
import { reconcileQuickAdd } from './quick-add';
import { installQuickRepost } from './quick-repost';
import { loadSettings, useSettings, type Settings } from './settings';
import tailwind from './generated.css';
import { useEffect, useState, useRef } from 'react';
import { ListPanel, FeatureToggle } from './ListPanel';
import { hideDiscovery } from './list-cache';
import { createRoot } from 'react-dom/client';
import { reconcileGrok, reconcileLists } from './features';
function App({ initial }: { initial: Settings }) {
  const { bind, error: settingsError } = useSettings(initial);
  const [repost, setRepost] = bind('quick-repost');
  useEffect(() => {
    if (repost) return installQuickRepost();
  }, [repost]);
  const [search, setSearch] = bind('search');
  const [grok, setGrok] = bind('grok');
  const [lists, setLists] = bind('lists');
  const [discovery, setDiscovery] = bind('discovery');
  const [manager, setManager] = bind('manager');
  const [autoSync, setAutoSync] = bind('auto-sync');

  const [capture, setCapture] = bind('capture');
  const [timeline, setTimeline] = bind('timeline');
  const [copyEnabled, setCopyEnabled] = bind('copy');
  const [tab, setTab] = useState<'settings' | 'lists' | 'debug' | 'search'>('settings');
  const [quick, setQuick] = bind('quick-add');
  const [recent, setRecent] = bind('recent-add');
  const [handle, setHandle] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    let frame = 0;
    const run = () => {
      frame = 0;
      guarded('grok', () => reconcileGrok(grok));
      guarded('navigation', () =>
        reconcileLists(lists, () => {
          setHandle('');
          setTab('lists');
          if (!dialog.current?.open) dialog.current?.showModal();
        }),
      );
      guarded('quick-add', () =>
        reconcileQuickAdd(
          quick,
          (h) => {
            setHandle(h);
            if (!dialog.current?.open) dialog.current?.showModal();
          },
          recent,
        ),
      );
      guarded('discovery', () => hideDiscovery(discovery));
    };
    const observer = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(run);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    run();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [grok, lists, discovery, manager, capture, timeline, copyEnabled, quick, recent]);
  return (
    <>
      <button
        className="launch"
        aria-label="X3 settings"
        onClick={() => {
          setHandle('');
          setTab('settings');
          dialog.current?.showModal();
        }}
      >
        ⚙
      </button>
      <dialog
        ref={dialog}
        onClose={() => setHandle('')}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current?.close();
        }}
      >
        <section>
          <div className="handle" />
          {settingsError && <small role="alert">Falha ao salvar: {settingsError}</small>}
          <header>
            <strong>X3</strong>
            <button onClick={() => dialog.current?.close()} aria-label="Close">
              ×
            </button>
          </header>
          {handle && quick ? (
            <QuickAddPanel key={handle} handle={handle} onClose={() => setHandle('')} />
          ) : (
            <>
              <nav className="flex gap-4 border-b border-solid border-[#71767b55]" aria-label="X3">
                <button
                  className="flex-1 py-3"
                  aria-pressed={tab === 'settings'}
                  onClick={() => setTab('settings')}
                >
                  Configurações
                </button>
                {search && (
                  <button
                    className="flex-1 py-3"
                    aria-pressed={tab === 'search'}
                    onClick={() => setTab('search')}
                  >
                    Busca
                  </button>
                )}
                {manager && (
                  <button
                    className="flex-1 py-3"
                    aria-pressed={tab === 'lists'}
                    onClick={() => setTab('lists')}
                  >
                    Listas
                  </button>
                )}
                <button
                  className="flex-1 py-3"
                  aria-pressed={tab === 'debug'}
                  onClick={() => setTab('debug')}
                >
                  Debug
                </button>
              </nav>
              {search && tab === 'search' && <SearchPanel />}
              {tab === 'debug' && (
                <DebugPanel
                  onInspect={() => {
                    dialog.current?.close();
                    inspectNext(() => {
                      setTab('debug');
                      if (!dialog.current?.open) dialog.current?.showModal();
                    });
                  }}
                />
              )}
              {(tab === 'settings' || (tab === 'lists' && !manager)) && (
                <>
                  <label>
                    <span>
                      Remove Grok<small>Hide Grok across X</small>
                    </span>
                    <input
                      type="checkbox"
                      role="switch"
                      checked={grok}
                      onChange={(e) => setGrok(e.target.checked)}
                    />
                  </label>
                  <label>
                    <span>
                      Lists<small>Add Lists to navigation</small>
                    </span>
                    <input
                      type="checkbox"
                      role="switch"
                      checked={lists}
                      onChange={(e) => setLists(e.target.checked)}
                    />
                  </label>
                  <FeatureToggle
                    title="Search Studio"
                    description="Busca avançada"
                    checked={search}
                    onChange={setSearch}
                  />
                  <FeatureToggle
                    title="Remover descoberta"
                    description="Ocultar sugestões de listas"
                    checked={discovery}
                    onChange={setDiscovery}
                  />
                  <FeatureToggle
                    title="Gerenciador"
                    description="Mostrar listas detectadas"
                    checked={manager}
                    onChange={setManager}
                  />
                  <FeatureToggle
                    title="Capturar membros"
                    description="Guardar membros visíveis localmente"
                    checked={capture}
                    onChange={setCapture}
                  />
                  <FeatureToggle
                    title="Sincronização automática"
                    description="Atualizar listas visitadas a cada cinco minutos"
                    checked={autoSync}
                    onChange={setAutoSync}
                  />
                  <FeatureToggle
                    title="Timeline de vídeos"
                    description="Busca de vídeos por lista"
                    checked={timeline}
                    onChange={setTimeline}
                  />
                  <FeatureToggle
                    title="Retweet com um clique"
                    description="Republicar diretamente pelo botão nativo"
                    checked={repost}
                    onChange={setRepost}
                  />
                  <FeatureToggle
                    title="Adição rápida"
                    description="Adicionar perfis a listas"
                    checked={quick}
                    onChange={setQuick}
                  />
                  <FeatureToggle
                    title="Última lista"
                    description="Atalho de inclusão com um clique"
                    checked={recent}
                    onChange={setRecent}
                  />
                  <FeatureToggle
                    title="Copiar membros"
                    description="Adicionar membros a outra lista"
                    checked={copyEnabled}
                    onChange={setCopyEnabled}
                  />
                </>
              )}
              {manager && (
                <div hidden={tab !== 'lists'}>
                  <ListPanel
                    autoSync={autoSync}
                    capture={capture}
                    timeline={timeline}
                    copyEnabled={copyEnabled}
                  />
                </div>
              )}
            </>
          )}
        </section>
      </dialog>
    </>
  );
}
installNetwork();
function mountApp() {
  if (!document.getElementById('x3-root')) {
    installDebug();
    const style = document.createElement('style');
    style.textContent = '[data-x3-hidden],[data-x3-discovery]{display:none!important}';
    document.head.append(style);
    const host = document.createElement('div');
    host.id = 'x3-root';
    document.body.append(host);
    const shadow = host.attachShadow({ mode: 'closed' });
    const css = document.createElement('style');
    css.textContent =
      tailwind +
      `:host{all:initial;font:15px TwitterChirp,system-ui,sans-serif;color:var(--x3-fg,#e7e9ea)}button,input{cursor:pointer}button{font:inherit;color:inherit;background:transparent;border:0}.launch{position:fixed;right:16px;top:calc(76px + env(safe-area-inset-top));z-index:2147483646;border-radius:999px;background:var(--x3-bg,#000);color:inherit;border:1px solid #71767b66;font-weight:700;padding:8px}dialog{position:fixed;inset:auto 0 0;margin:0 auto;width:min(100%,600px);max-width:100%;max-height:85dvh;overflow:auto;box-sizing:border-box;border:0;border-radius:24px 24px 0 0;padding:0;background:var(--x3-bg,#000);color:inherit;animation:rise .25s cubic-bezier(.2,.8,.2,1)}dialog::backdrop{background:#0008}section{padding:12px 20px calc(24px + env(safe-area-inset-bottom))}.handle{width:36px;height:4px;background:#71767b;border-radius:4px;margin:0 auto 16px}header,label{display:flex;align-items:center;justify-content:space-between;padding:16px 0}header{font-size:20px}label{border-top:1px solid #71767b55;font-weight:600}small{display:block;color:#71767b;font-weight:400;margin-top:4px}input[role=switch]{appearance:none;width:44px;height:24px;background:#536471;border-radius:20px;position:relative}input[role=switch]:checked{background:#1d9bf0}input[role=switch]:before{content:'';position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:white;transition:transform .2s}input[role=switch]:checked:before{transform:translateX(20px)}.list-row{display:flex;flex-wrap:wrap;gap:8px;padding:12px 0;border-top:1px solid #71767b55}.native-action{color:inherit;text-decoration:none;border:1px solid #71767b66;border-radius:999px;padding:6px 12px}@keyframes rise{from{transform:translateY(100%)}to{transform:translateY(0)}}@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}`;
    const theme = () => {
      host.style.setProperty('--x3-bg', getComputedStyle(document.body).backgroundColor);
      host.style.setProperty('--x3-fg', getComputedStyle(document.body).color);
    };
    theme();
    new MutationObserver(theme).observe(document.body, {
      attributes: true,
      attributeFilter: ['style', 'class'],
    });
    const root = document.createElement('div');
    shadow.append(css, root);
    const app = createRoot(root, {
      onUncaughtError: (e) => debug('react', 'error', 'uncaught', String(e)),
      onRecoverableError: (e) => debug('react', 'error', 'recoverable', String(e)),
    });
    void loadSettings()
      .then((initial) => app.render(<App initial={initial} />))
      .catch((e) =>
        app.render(
          <button className="launch" onClick={() => location.reload()} title={String(e)}>
            X3: erro no IndexedDB · tentar novamente
          </button>,
        ),
      );
  }
}
if (document.readyState === 'loading')
  document.addEventListener('DOMContentLoaded', mountApp, { once: true });
else mountApp();
