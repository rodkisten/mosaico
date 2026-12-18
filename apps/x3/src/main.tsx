import { identity, switchChannel, storageKey } from "./channel";
import { observeDom } from "./dom-scheduler";
import { RelayPanel, RelayBadge, installRelayMedia } from "./relay-media";
import { useUpdateStatus, UpdatePanel } from "./updates";
import { installMosaicoAutoSync } from "./mosaico-coordinator";
import { MosaicoPanel } from "./MosaicoPanel";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false },
    mutations: { retry: false },
  },
});
import { navigateShell, useShellRoute, type ShellTab } from "./shell-router";
import debugCss from "./debug.css";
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
import {
  cachedSettings,
  loadSettings,
  useSettings,
  type Settings,
} from "./settings";
import tailwind from "./generated.css";
import { useEffect, useState, useRef } from "react";
import { ListPanel, FeatureToggle } from "./ListPanel";
import { hideDiscovery } from "./list-cache";
import { createRoot } from "react-dom/client";
import { AppearanceControls, useAppearance } from "./appearance";
import { reconcileAds, reconcileGrok, reconcileLists } from "./features";
function turboEnabled() {
  try {
    return localStorage.getItem(storageKey("x3:turbo-mount")) !== "0";
  } catch {
    return true;
  }
}
function App({ initial }: { initial: Settings }) {
  const [turbo, setTurbo] = useState(turboEnabled);
  const [targetChannel, setTargetChannel] = useState(identity.branch);

  const [drawerOpen, setDrawerOpen] = useState(false);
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
    document.getElementById("x3-root")?.setAttribute("data-x3-ready", "true");
  }, []);
  const update = useUpdateStatus();
  const { bind, error: settingsError } = useSettings(initial);
  const [repost, setRepost] = bind("quick-repost");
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

  const [capture, setCapture] = bind("capture");
  const [timeline, setTimeline] = bind("timeline");
  const [copyEnabled, setCopyEnabled] = bind("copy");
  const { tab } = useShellRoute();
  const setTab = (value: ShellTab) => navigateShell({ tab: value });
  const [quick, setQuick] = bind("quick-add");
  const [recent, setRecent] = bind("recent-add");
  const [profileLists, setProfileLists] = bind("profile-lists");
  const [profileNative, setProfileNative] = bind("profile-list-native");
  const [handle, setHandle] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const backdropPress = useRef(false);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;

    const key = "x3:drawer-open";

    try {
      if (sessionStorage.getItem(storageKey(key)) === "1" && !element.open) {
        element.showModal();
      }
    } catch {}

    setDrawerOpen(element.open);
    const observer = new MutationObserver(() => {
      setDrawerOpen(element.open);
      try {
        sessionStorage.setItem(storageKey(key), element.open ? "1" : "0");
      } catch {}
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
      <ProfileLists
        enabled={profileLists}
        native={profileNative}
        open={(h) => {
          setHandle(h);
          if (!dialog.current?.open) dialog.current?.showModal();
        }}
      />
      <button
        className="launch"
        aria-label={
          update.latest ? "X3 settings · atualização disponível" : "X3 settings"
        }
        data-testid="x3-launch"
        onClick={() => {
          setHandle("");
          setTab("settings");
          dialog.current?.showModal();
        }}
      >
        ⚙
        {update.latest && (
          <span style={{ color: "#1d9bf0", marginLeft: 4 }}>●</span>
        )}
      </button>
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
                style={{
                  color: identity.stable ? "inherit" : "#f97316",
                }}
              >
                {identity.stable ? "Stable" : identity.branch}
                {" · "}
                {__X3_VERSION__}
              </small>
            </div>
            <button
              onClick={() => dialog.current?.close()}
              aria-label="Close"
              data-testid="x3-close"
            >
              ×
            </button>
          </header>
          {(!turbo || drawerOpen) &&
            (handle && quick ? (
              <QuickAddPanel
                key={handle}
                handle={handle}
                onClose={() => setHandle("")}
              />
            ) : (
              <>
                <Tabs.Root
                  value={
                    (tab === "lists" && !manager) ||
                    (tab === "search" && !search)
                      ? "settings"
                      : tab
                  }
                  onValueChange={(v) => setTab(v as typeof tab)}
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
                      hidden={tab !== "search"}
                    >
                      <SearchPanel />
                    </Tabs.Content>
                  )}
                  <Tabs.Content
                    value="relay"
                    forceMount={!turbo ? true : undefined}
                    hidden={tab !== "relay"}
                  >
                    <RelayPanel />
                  </Tabs.Content>
                  <Tabs.Content value="mosaico">
                    <MosaicoPanel />
                  </Tabs.Content>
                  <Tabs.Content
                    value="debug"
                    forceMount={!turbo ? true : undefined}
                    hidden={tab !== "debug"}
                  >
                    <DebugPanel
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
                  <Tabs.Content
                    value="settings"
                    forceMount={!turbo ? true : undefined}
                    hidden={tab !== "settings"}
                  >
                    <UpdatePanel status={update} />
                    <div className="list-row">
                      <div style={{ width: "100%" }}>
                        <strong>Canal desta aba</strong>
                        <small>
                          Informe uma branch X3 instalada ou main para voltar à
                          Stable.
                        </small>
                      </div>
                      <input
                        aria-label="X3 channel"
                        value={targetChannel}
                        onChange={(event) =>
                          setTargetChannel(event.target.value)
                        }
                        style={{
                          flex: 1,
                          minWidth: 0,
                          border: "1px solid #71767b66",
                          borderRadius: 8,
                          padding: 8,
                          color: "inherit",
                          background: "transparent",
                        }}
                      />
                      <button
                        className="native-action"
                        disabled={
                          targetChannel === identity.branch ||
                          (targetChannel !== "main" &&
                            (!targetChannel.toLowerCase().includes("x3") ||
                              targetChannel === "x3-releases"))
                        }
                        onClick={() => switchChannel(targetChannel)}
                      >
                        Alternar
                      </button>
                      {!identity.stable && (
                        <button
                          className="native-action"
                          onClick={() => switchChannel("main")}
                        >
                          Voltar à Stable
                        </button>
                      )}
                    </div>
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
                    <AppearanceControls {...appearance} />
                    <FeatureToggle
                      title="Ocultar Spaces"
                      description="Remover Spaces da navegação do X"
                      checked={spaces}
                      onChange={setSpaces}
                    />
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
                      hidden={tab !== "lists"}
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
declare const __X3_VERSION__: string;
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
        :is(a[href="/i/spaces"], a[href="/i/spaces/"], a[href^="/i/spaces?"],
          [data-testid="AppTabBar_Spaces_Link"], [data-testid="SideNav_Spaces_Link"]) {
        display: none !important;
      }
      html[data-x3-hide-spaces] :is(nav, [role="navigation"], [role="menu"])
        :is(li, div):has(> :only-child:is(a[href="/i/spaces"],
          a[href="/i/spaces/"], a[href^="/i/spaces?"],
          [data-testid="AppTabBar_Spaces_Link"], [data-testid="SideNav_Spaces_Link"])) {
        display: none !important;
      }
    `;
    spacesStyle.textContent += `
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
      tailwind +
      `\n[data-x3-portal='quick-add']{display:inline-flex!important;align-items:center;flex:0 0 auto;vertical-align:middle;color:inherit}[data-x3-portal='quick-add']>span{display:inline-flex;align-items:center;gap:4px}[data-x3-portal='quick-add'] button{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;min-width:36px;padding:0;border:1px solid #71767b66;border-radius:50%;background:transparent;color:inherit;cursor:pointer;flex-shrink:0}[data-x3-portal='quick-add'] button:hover{background:#71767b22}[data-x3-portal='quick-add'] button:focus-visible{outline:2px solid #1d9bf0;outline-offset:2px}[data-x3-portal='quick-add'] button:disabled{opacity:.5}[data-x3-portal='quick-add'] svg{display:block;width:20px;height:20px;flex:none}\n` +
      "\n" +
      "@scope (#x3-root) {" +
      debugCss +
      "}" +
      `@scope (#x3-root) {:scope{all:initial;font:15px TwitterChirp,system-ui,sans-serif;color:var(--x3-fg,#e7e9ea)}button,input{cursor:pointer}button{font:inherit;color:inherit;background:transparent;border:0}.launch{position:fixed;right:16px;top:calc(76px + env(safe-area-inset-top));z-index:2147483646;border-radius:999px;background:var(--x3-bg,#000);color:inherit;border:1px solid #71767b66;font-weight:700;padding:8px}dialog{position:fixed;inset:auto 0 0;margin:0 auto;width:min(100%,600px);max-width:100%;max-height:85dvh;overflow:auto;box-sizing:border-box;border:0;border-radius:24px 24px 0 0;padding:0;background:var(--x3-bg,#000);color:inherit;animation:x3-rise .25s cubic-bezier(.2,.8,.2,1)}dialog::backdrop{background:#0008}section{padding:12px 20px calc(24px + env(safe-area-inset-bottom))}.handle{width:36px;height:4px;background:#71767b;border-radius:4px;margin:0 auto 16px}header,label{display:flex;align-items:center;justify-content:space-between;padding:16px 0}header{font-size:20px}label{border-top:1px solid #71767b55;font-weight:600}small{display:block;color:#71767b;font-weight:400;margin-top:4px}input[role=switch]{appearance:none;width:44px;height:24px;background:#536471;border-radius:20px;position:relative}input[role=switch]:checked{background:#1d9bf0}input[role=switch]:before{content:'';position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:white;transition:transform .2s}input[role=switch]:checked:before{transform:translateX(20px)}.list-row{display:flex;flex-wrap:wrap;gap:8px;padding:12px 0;border-top:1px solid #71767b55}.native-action{color:inherit;text-decoration:none;border:1px solid #71767b66;border-radius:999px;padding:6px 12px}@keyframes x3-rise{from{transform:translateY(100%)}to{transform:translateY(0)}}@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}}`;
    const theme = () => {
      host.style.setProperty(
        "--x3-bg",
        getComputedStyle(document.body).backgroundColor,
      );
      host.style.setProperty("--x3-fg", getComputedStyle(document.body).color);
    };
    theme();
    new MutationObserver(theme).observe(document.body, {
      attributes: true,
      attributeFilter: ["style", "class"],
    });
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
