import { installX3LiveTheme } from "./uai-live-theme";
import { readDrawerOpen, writeDrawerOpen } from "./drawer-storage";
import { NativeTweetHashtags } from "./NativeTweetHashtags";
import { LaunchButton } from "./LaunchButton";
import { HashtagDock } from "./HashtagDock";
import { resolveX3Theme } from "./theme";
import { rememberChannel } from "./channel-presence";
import { ChannelManager } from "./ChannelManager";
import { identity, storageKey } from "./channel";
import { observeDom } from "./dom-scheduler";
import { RelayPanel, RelayBadge, installRelayMedia } from "./relay-media";
import { useUpdateStatus, UpdatePanel } from "./updates";
import { installMosaicoAutoSync } from "./mosaico-coordinator";
import { MosaicoPanel } from "./MosaicoPanel";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  navigateShell,
  restoreShellAccount,
  useShellRoute,
  type ShellTab,
} from "./shell-router";
import debugCss from "./debug.css";
import uiCss from "./ui.css";
import * as Tabs from "@radix-ui/react-tabs";
import { installNetwork } from "./network";
import { SearchPanel } from "./SearchPanel";
import { inspectNext } from "./inspector";
import { DebugPanel } from "./DebugPanel";
import { debug, guarded, installDebug } from "./debug";
import { QuickAddPanel } from "./QuickAddPanel";
import { NativeSearch } from "./native-search";
import { ProfileLists } from "./ProfileLists";
import { QuickAddPortals } from "./QuickAddPortals";
import { installQuickRepost } from "./quick-repost";
import { installSocialIntents } from "./social-intents";
import { installMembershipWorker } from "./membership-worker";
import {
  cachedSettings,
  loadSettings,
  useSettings,
  type Settings,
} from "./settings";
import tailwind from "./generated.css";
import { useEffect, useState, useRef } from "react";
import { ListPanel, FeatureToggle } from "./ListPanel";
import { accountId, hideDiscovery } from "./list-cache";
import { startSmartListScheduler } from "./smart-list-scheduler";
import { createRoot } from "react-dom/client";
import { AppearanceControls, useAppearance } from "./appearance";
import { reconcileAds, reconcileGrok, reconcileLists } from "./features";

declare const __X3_VERSION__: string;

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false },
    mutations: { retry: false },
  },
});

function turboEnabled() {
  try {
    return localStorage.getItem(storageKey("x3:turbo-mount")) !== "0";
  } catch {
    return true;
  }
}

// ============================================================================
// 🚨 AGENT: REFATORAÇÃO CRÍTICA — QUEBRAR `App` E `mountApp` 🚨
// Motivo: Este arquivo concentra bootstrap de CSS/DOM, `App` inteiro,
// schedulers em background, gerenciamento de `<dialog>`, e a aba `Settings`.
// Extrair:
//   1. `<SettingsTab />` -> `./SettingsTab.tsx`
//   2. `useBackgroundSchedulers` -> `./use-background-schedulers.ts`
//   3. `injectStyles` / `installThemeObserver` -> `./styles-bootstrap.ts`
// ============================================================================
function App({ initial }: { initial: Settings }) {
  const [turbo, setTurbo] = useState(turboEnabled);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // ==========================================================================
  // 🚨 AGENT: EXTRAIR SCHEDULERS (Mosaico, SmartList, ShellAccount) PARA `useBackgroundSchedulers` 🚨
  // ==========================================================================
  useEffect(() => {
    if (!turbo) return installMosaicoAutoSync();
    let cleanup: (() => void) | undefined;
    const timer = window.setTimeout(() => {
      cleanup = installMosaicoAutoSync();
    }, 1200);
    return () => {
      clearTimeout(timer);
      cleanup?.();
    };
  }, [turbo]);

  useEffect(() => {
    performance.mark("x3:react-ready");
    rememberChannel();
    document.getElementById("x3-root")?.setAttribute("data-x3-ready", "true");
  }, []);

  const update = useUpdateStatus();
  const { bind, error: settingsError } = useSettings(initial);
  const [repost, setRepost] = bind("quick-repost");

  useEffect(() => installSocialIntents(), []);
  useEffect(() => installMembershipWorker(), []);

  useEffect(() => {
    if (repost) return installQuickRepost();
  }, [repost]);

  const [search, setSearch] = bind("search");
  const [ads, setAds] = bind("ads");
  const [grok, setGrok] = bind("grok");
  const [spaces, setSpaces] = bind("hide-spaces");
  const appearance = useAppearance(spaces);

  useEffect(() => {
    document.documentElement.toggleAttribute("data-x3-hide-spaces", spaces);
    return () => {
      document.documentElement.removeAttribute("data-x3-hide-spaces");
    };
  }, [spaces]);

  const [lists, setLists] = bind("lists");
  const [discovery, setDiscovery] = bind("discovery");
  const [manager, setManager] = bind("manager");
  const [autoSync, setAutoSync] = bind("auto-sync");

  useEffect(() => {
    if (!autoSync) return;
    let owner: string | undefined;
    let stop: (() => void) | undefined;
    const reconcile = () => {
      const current = accountId() || undefined;
      if (current === owner) return;
      stop?.();
      stop = undefined;
      owner = current;
      if (current) {
        stop = startSmartListScheduler(current, (error) =>
          debug("smart-lists", "error", "scheduler", String(error)),
        );
      }
    };
    reconcile();
    const timer = window.setInterval(reconcile, 5000);
    return () => {
      clearInterval(timer);
      stop?.();
    };
  }, [autoSync]);

  const [capture, setCapture] = bind("capture");
  const [timeline, setTimeline] = bind("timeline");
  const [copyEnabled, setCopyEnabled] = bind("copy");
  const { tab } = useShellRoute();

  useEffect(() => {
    restoreShellAccount();
    const timer = window.setInterval(restoreShellAccount, 2000);
    return () => clearInterval(timer);
  }, []);

  const setTab = (value: ShellTab) => navigateShell({ tab: value });
  const [quick, setQuick] = bind("quick-add");
  const [recent, setRecent] = bind("recent-add");
  const [profileLists, setProfileLists] = bind("profile-lists");
  const [profileNative, setProfileNative] = bind("profile-list-native");
  const [handle, setHandle] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const backdropPress = useRef(false);

  // ✅ BUG CORRIGIDO: `activeTab` único evita que `Tabs.Content value="settings"`
  // fique com `hidden={true}` quando `manager` ou `search` são desativados com o drawer aberto.
  const activeTab: ShellTab =
    (tab === "lists" && !manager) || (tab === "search" && !search)
      ? "settings"
      : tab;

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;

    if (readDrawerOpen() && !element.open) {
      try {
        element.showModal();
      } catch (error) {
        debug("navigation", "error", "drawer-restore", String(error));
      }
    }

    setDrawerOpen(element.open);

    const observer = new MutationObserver(() => {
      setDrawerOpen(element.open);
      writeDrawerOpen(element.open);
    });

    observer.observe(element, {
      attributes: true,
      attributeFilter: ["open"],
    });

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const run = () => {
      guarded("ads", () => reconcileAds(ads));
      guarded("grok", () => reconcileGrok(grok));
      guarded("navigation", () =>
        reconcileLists(lists, () => {
          setHandle("");
          setTab("lists");
          if (!dialog.current?.open) dialog.current?.showModal();
        }),
      );
      guarded("discovery", () => hideDiscovery(discovery));
    };
    const unsubscribe = observeDom(run);
    run();
    return unsubscribe;
  }, [
    ads,
    grok,
    lists,
    discovery,
    manager,
    capture,
    timeline,
    copyEnabled,
    quick,
    recent,
  ]);

  return (
    <>
      <QuickAddPortals
        enabled={quick}
        recent={recent}
        open={(h) => {
          setHandle(h);
          if (!dialog.current?.open) dialog.current?.showModal();
        }}
      />
      <NativeSearch enabled={search} />
      <HashtagDock enabled={search} />
      <NativeTweetHashtags enabled={appearance.compactHashtags} />
      <ProfileLists
        enabled={profileLists}
        native={profileNative}
        open={(h) => {
          setHandle(h);
          if (!dialog.current?.open) dialog.current?.showModal();
        }}
      />
      <LaunchButton
        onOpenLists={
          manager
            ? () => {
                setHandle("");
                restoreShellAccount();
                setTab("lists");
                if (!dialog.current?.open) {
                  dialog.current?.showModal();
                }
              }
            : undefined
        }
        updateAvailable={Boolean(update.latest)}
        onOpen={() => {
          setHandle("");
          restoreShellAccount();
          if (activeTab !== tab) {
            setTab("settings");
          }
          if (!dialog.current?.open) dialog.current?.showModal();
        }}
      />
      <dialog
        data-testid="x3-dialog"
        ref={dialog}
        onPointerDown={(e) => {
          backdropPress.current = e.target === e.currentTarget;
        }}
        onPointerCancel={() => {
          backdropPress.current = false;
        }}
        onClick={(e) => {
          const startedOnBackdrop = backdropPress.current;
          backdropPress.current = false;
          if (!startedOnBackdrop || e.target !== e.currentTarget) return;
          const r = e.currentTarget.getBoundingClientRect();
          if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            e.currentTarget.close();
        }}
        onClose={() => setHandle("")}
      >
        <section>
          <div className="handle" />
          {settingsError && (
            <small role="alert">Falha ao salvar: {settingsError}</small>
          )}
          <header>
            <div>
              <strong>X3</strong>
              <small
                data-testid="x3-channel-label"
                className={identity.stable ? "text-inherit" : "text-orange-500"}
              >
                {identity.stable ? "Stable" : identity.branch}
                {" · "}
                {__X3_VERSION__}
              </small>
            </div>
            <button
              onClick={() => dialog.current?.close()}
              aria-label="Fechar X3"
              data-testid="x3-close"
            >
              ×
            </button>
          </header>
          {(!turbo || drawerOpen) &&
            (handle && quick ? (
              <div className="x3-quick-body">
                <QuickAddPanel
                  key={handle}
                  handle={handle}
                  onClose={() => setHandle("")}
                />
              </div>
            ) : (
              <>
                <Tabs.Root
                  className="x3-panel-tabs"
                  value={activeTab}
                  onValueChange={(v) => setTab(v as ShellTab)}
                >
                  <Tabs.List className="x3-tabs" aria-label="X3">
                    <Tabs.Trigger
                      data-testid="x3-tab-settings"
                      value="settings"
                    >
                      Ajustes
                    </Tabs.Trigger>
                    {search && (
                      <Tabs.Trigger data-testid="x3-tab-search" value="search">
                        Busca
                      </Tabs.Trigger>
                    )}
                    {manager && (
                      <Tabs.Trigger data-testid="x3-tab-lists" value="lists">
                        Listas
                      </Tabs.Trigger>
                    )}
                    <Tabs.Trigger value="mosaico">Mosaico</Tabs.Trigger>
                    <Tabs.Trigger value="relay">
                      Relay <RelayBadge />
                    </Tabs.Trigger>
                    <Tabs.Trigger data-testid="x3-tab-debug" value="debug">
                      Debug
                    </Tabs.Trigger>
                  </Tabs.List>
                  {search && (
                    <Tabs.Content
                      value="search"
                      forceMount={!turbo ? true : undefined}
                      hidden={activeTab !== "search"}
                    >
                      <SearchPanel />
                    </Tabs.Content>
                  )}
                  <Tabs.Content
                    value="relay"
                    forceMount={!turbo ? true : undefined}
                    hidden={activeTab !== "relay"}
                  >
                    <RelayPanel />
                  </Tabs.Content>
                  <Tabs.Content
                    value="mosaico"
                    forceMount={!turbo ? true : undefined}
                    hidden={activeTab !== "mosaico"}
                  >
                    <MosaicoPanel />
                  </Tabs.Content>
                  <Tabs.Content
                    value="debug"
                    forceMount={!turbo ? true : undefined}
                    hidden={activeTab !== "debug"}
                  >
                    <DebugPanel
                      onNavigate={(target) =>
                        setTab(
                          target === "lists" && !manager ? "settings" : target,
                        )
                      }
                      onInspect={() => {
                        dialog.current?.close();
                        inspectNext(() => {
                          setTab("debug");
                          if (!dialog.current?.open)
                            dialog.current?.showModal();
                        });
                      }}
                    />
                  </Tabs.Content>
                  {/* =========================================================
                      🚨 AGENT: EXTRAIR `<SettingsTab />` PARA `./SettingsTab.tsx` 🚨
                      Motivo: Quase 20 toggles de configuração inline deixam o
                      `App` enorme e difícil de ler.
                      ========================================================= */}
                  <Tabs.Content
                    value="settings"
                    className="x3-panel"
                    forceMount={!turbo ? true : undefined}
                    hidden={activeTab !== "settings"}
                  >
                    <UpdatePanel status={update} />
                    <ChannelManager />
                    <FeatureToggle
                      title="Montagem turbo"
                      description="Painéis sob demanda e serviços em segundo plano"
                      checked={turbo}
                      onChange={(value) => {
                        setTurbo(value);
                        try {
                          localStorage.setItem(
                            storageKey("x3:turbo-mount"),
                            value ? "1" : "0",
                          );
                        } catch {}
                      }}
                    />

                    <FeatureToggle
                      title="Ocultar anúncios"
                      description="Ocultar publicações patrocinadas identificadas pelo X"
                      checked={ads}
                      onChange={setAds}
                    />
                    <label className="x3-setting">
                      <span>
                        Remover Grok
                        <small>Ocultar Grok na interface do X</small>
                      </span>
                      <input
                        type="checkbox"
                        role="switch"
                        checked={grok}
                        onChange={(e) => setGrok(e.target.checked)}
                      />
                    </label>
                    <AppearanceControls {...appearance} />
                    <FeatureToggle
                      title="Ocultar Spaces"
                      description="Remover Spaces da navegação do X"
                      checked={spaces}
                      onChange={setSpaces}
                    />
                    <label className="x3-setting">
                      <span>
                        Listas<small>Adicionar Listas à navegação</small>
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
                      title="Listas no perfil"
                      description="Mostrar listas conhecidas no cache local"
                      checked={profileLists}
                      onChange={setProfileLists}
                    />
                    <FeatureToggle
                      title="Abrir lista nativa"
                      description="Desativado: abrir timeline de pesquisa"
                      checked={profileNative}
                      onChange={setProfileNative}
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
                  </Tabs.Content>
                  {manager && (
                    <Tabs.Content
                      value="lists"
                      forceMount={!turbo ? true : undefined}
                      hidden={activeTab !== "lists"}
                    >
                      <ListPanel
                        autoSync={autoSync}
                        capture={capture}
                        timeline={timeline}
                        copyEnabled={copyEnabled}
                      />
                    </Tabs.Content>
                  )}
                </Tabs.Root>
              </>
            ))}
        </section>
      </dialog>
    </>
  );
}

installRelayMedia();
installNetwork();

// ============================================================================
// 🚨 AGENT: EXTRAIR `mountApp` (INJEÇÃO DE ESTILOS + THEME OBSERVER) PARA `./bootstrap.tsx` 🚨
// ============================================================================
function mountApp() {
  if (!document.getElementById("x3-root")) {
    installDebug();
    const style = document.createElement("style");
    style.textContent =
      "[data-x3-hidden],[data-x3-discovery],[data-x3-ad]{display:none!important}";
    document.head.append(style);
    const spacesStyle = document.createElement("style");
    spacesStyle.textContent = `
      html[data-x3-hide-spaces] :is(nav, [role="navigation"], [role="menu"])
        :is(li, div):has(> :only-child:is(a[href="/i/spaces"],
          a[href="/i/spaces/"], a[href^="/i/spaces?"],
          [data-testid="AppTabBar_Spaces_Link"], [data-testid="SideNav_Spaces_Link"])) {
        display: none !important;
      }
      html[data-x3-hide-spaces] :is(
        a[href="/i/spaces"], a[href="/i/spaces/"], a[href^="/i/spaces?"],
        a[href="/i/spaces/start"], a[href="/i/spaces/live"],
        [data-testid="AppTabBar_Spaces_Link"], [data-testid="SideNav_Spaces_Link"],
        [data-testid="AppTabBar_Spaces"], [data-testid="SideNav_Spaces"],
        :is(nav, [role="navigation"], [role="menu"], [data-testid="BottomBar"])
          :is(a, button, [role="tab"], [role="menuitem"]):is(
            [aria-label="Spaces" i], [aria-label="Espaços" i], [data-testid*="spaces" i])
      ):not(article *) { display: none !important; }
    `;
    document.head.append(spacesStyle);
    const host = document.createElement("div");
    host.id = "x3-root";
    host.dataset.version = __X3_VERSION__;
    host.dataset.x3Version = __X3_VERSION__;
    host.dataset.x3Channel = identity.branch;
    host.dataset.x3ChannelId = identity.id;
    document.body.append(host);
    const css = document.createElement("style");
    css.textContent =
      "@layer x3-base, theme, components, utilities;\n" +
      tailwind +
      `\n[data-x3-portal='quick-add']{display:inline-flex!important;align-items:center;flex:0 0 auto;vertical-align:middle;color:inherit}[data-x3-portal='quick-add']>span{display:inline-flex;align-items:center;gap:4px}[data-x3-portal='quick-add'] button{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;min-width:36px;padding:0;border:1px solid #71767b66;border-radius:50%;background:transparent;color:inherit;cursor:pointer;flex-shrink:0}[data-x3-portal='quick-add'] button:hover{background:#71767b22}[data-x3-portal='quick-add'] button:focus-visible{outline:2px solid #1d9bf0;outline-offset:2px}[data-x3-portal='quick-add'] button:disabled{opacity:.5}[data-x3-portal='quick-add'] svg{display:block;width:20px;height:20px;flex:none}\n` +
      "\n" +
      debugCss +
      "\n" +
      uiCss;
    const theme = () => {
      const body = getComputedStyle(document.body);
      const page = getComputedStyle(document.documentElement);
      const colors = resolveX3Theme(
        body.backgroundColor,
        page.backgroundColor,
        body.color,
        matchMedia("(prefers-color-scheme: dark)").matches,
      );
      host.dataset.theme = colors.mode;
      host.style.setProperty("--x3-bg", colors.background);
      host.style.setProperty("--x3-fg", colors.foreground);
    };
    theme();
    installX3LiveTheme(host);
    const themeObserver = new MutationObserver(theme);
    for (const node of [document.body, document.documentElement]) {
      themeObserver.observe(node, {
        attributes: true,
        attributeFilter: ["style", "class"],
      });
    }
    matchMedia("(prefers-color-scheme: dark)").addEventListener(
      "change",
      theme,
    );
    const root = document.createElement("div");
    root.dataset.x3App = "true";
    css.id = "x3-ui-style";
    host.append(css, root);
    const app = createRoot(root, {
      onUncaughtError: (e) => debug("react", "error", "uncaught", String(e)),
      onRecoverableError: (e) =>
        debug("react", "error", "recoverable", String(e)),
    });
    performance.mark("x3:settings-start");
    const render = (initial: Settings) =>
      app.render(
        <QueryClientProvider client={queryClient}>
          <App initial={initial} />
        </QueryClientProvider>,
      );
    const cached = turboEnabled() ? cachedSettings() : null;
    if (cached) {
      host.dataset.x3SettingsSource = "cache";
      render(cached);
    }
    void loadSettings()
      .then((initial) => {
        performance.mark("x3:settings-ready");
        performance.measure(
          "x3:settings",
          "x3:settings-start",
          "x3:settings-ready",
        );
        if (!cached) {
          host.dataset.x3SettingsSource = "indexeddb";
          render(initial);
        } else {
          window.dispatchEvent(
            new CustomEvent("x3:settings-hydrated", { detail: initial }),
          );
        }
      })
      .catch((e) => {
        debug("settings", "error", "bootstrap", String(e));
        if (!cached)
          app.render(
            <button
              className="launch"
              onClick={() => location.reload()}
              title={String(e)}
            >
              X3: erro no IndexedDB · tentar novamente
            </button>,
          );
      });
  }
}

if (turboEnabled() && document.body && document.head) mountApp();
else if (document.readyState === "loading")
  document.addEventListener("DOMContentLoaded", mountApp, { once: true });
else mountApp();
