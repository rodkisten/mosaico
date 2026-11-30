import { RUNTIME_LIMITS } from "@/config/runtime.js";
import {
  RODX_SELECTORS,
  NATIVE_X_SELECTORS,
  COMPOSITE_SELECTORS,
  DOM_SELECTORS,
} from "@/selectors.js";
import { createListsModule } from "@/userscripts/rodx-studio/bootstrap/initializeLists.js";
import { PREFIX } from "@/userscripts/rodx-studio/config/search.js";
import type { StudioRuntime } from "@/userscripts/rodx-studio/core/studio-runtime.js";
import { applyPostLimit } from "@/userscripts/rodx-studio/feeds/local-limits.js";
import { installRecommendationCleanup } from "@/userscripts/rodx-studio/feeds/recommendations.js";
import { tick } from "@/userscripts/rodx-studio/identity/navigation.js";
import { DirectLinks } from "@/userscripts/rodx-studio/links/direct.js";
import { createListAccess } from "@/userscripts/rodx-studio/lists/access.tsx";
import { ImmersiveDownload } from "@/userscripts/rodx-studio/media/download.tsx";
import { newDraft } from "@/userscripts/rodx-studio/search/actions.js";
import { installListTypeahead } from "@/userscripts/rodx-studio/search/list-typeahead.tsx";
import { state } from "@/userscripts/rodx-studio/state/deck.js";
import { saveState, gmAvailable, normalizedPreset, normalizedSearch } from "@/userscripts/rodx-studio/storage/persistence.js";
import { CloudSync } from "@/userscripts/rodx-studio/sync/cloud.js";
import { Relay } from "@/userscripts/rodx-studio/telegram/relay.tsx";
import { ensureDock, repaint } from "@/userscripts/rodx-studio/ui/dock.tsx";
import { performAction } from "@/userscripts/rodx-studio/ui/events.tsx";
import { renderDock } from "@/userscripts/rodx-studio/ui/search-workbench.tsx";

// ============================================================================
// Constantes Semânticas e Mensagens
// ============================================================================
const HOTKEYS = {
  keyS: "KeyS",
  escape: "Escape",
} as const;

const MENU_COMMANDS = {
  openDeck: "Abrir RodX Search Deck",
  newSearch: "Nova busca avançada",
  cloudConfig: "Nuvem D1: configurar chave pessoal",
} as const;

const STUDIO_JOBS = {
  cloudRefresh: "cloud.refresh",
  identityNavigation: "identity.navigation",
  uiDock: "ui.dock",
  feedsFilters: "feeds.filters",
  searchNavigation: "search.navigation",
  profileLists: "profile.lists",
  tweetsEnhance: "tweets.enhance",
  linksTelegram: "links.telegram",
  translationNative: "translation.native",
  mediaSetup: "media.setup",
  layoutTweets: "layout.tweets",
  uiQuickActions: "ui.quick-actions",
} as const;

const STUDIO_GROUPS = {
  hygiene: "hygiene",
  profile: "profile",
  links: "links",
  translation: "translation",
  media: "media",
  layout: "layout",
} as const;

const UI_TEXTS = {
  storageErrorLog: "[RodX] Storage update inválido:",
} as const;

const FEED_MEDIA_TYPES = {
  video: "video",
  image: "image",
  media: "media",
  all: "all",
} as const;

type BootstrapLifecycle = {
  databaseSaveTimer?: ReturnType<typeof setTimeout>;
  refreshingCloud: boolean;
};

const bootstrapLifecycle = new WeakMap<StudioRuntime, BootstrapLifecycle>();

function lifecycle(Studio: StudioRuntime): BootstrapLifecycle {
  let current = bootstrapLifecycle.get(Studio);
  if (!current) {
    current = { refreshingCloud: false };
    bootstrapLifecycle.set(Studio, current);
  }
  return current;
}

// TODO: injetar contexto para substituir helpers
// ============================================================================
// Funções Semânticas Especializadas
// ============================================================================

export function blockNativeTweetOpenOnClicks(event: MouseEvent): void {
  const el = event.target instanceof Element ? event.target : null;
  if (!el || el.closest(RODX_SELECTORS.studioSelectionRoots)) {
    return;
  }
  if (
    !state.visual.blockTweetOpen ||
    event.defaultPrevented ||
    event.detail === 0 ||
    (event.button != null && event.button !== 0) ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return;
  }
  const article = el.closest<HTMLElement>(NATIVE_X_SELECTORS.tweet);
  if (!article || article.closest(NATIVE_X_SELECTORS.xOverlayLayers)) {
    return;
  }
  if (el.closest(COMPOSITE_SELECTORS.tweetInteractiveElements())) {
    return;
  }
  if (window.getSelection()?.toString().trim()) {
    return;
  }
  event.preventDefault();
  event.stopImmediatePropagation();
}

export function handleCrossTabStorageSynchronization(event: StorageEvent): void {
  if (gmAvailable || event.key !== PREFIX + state.account) {
    return;
  }
  try {
    const db = JSON.parse(event.newValue || "null");
    state.searches = Array.isArray(db?.searches) ? db.searches.map(normalizedSearch).filter(Boolean) : [];
    state.presets = Array.isArray(db?.presets) ? db.presets.map(normalizedPreset).filter(Boolean) : [];
    state.selectionList = Array.isArray(db?.selectionList) ? db.selectionList.slice(0, 150) : [];
    repaint();
  } catch (err) {
    console.warn(UI_TEXTS.storageErrorLog, err);
  }
}

export function handleGlobalKeyboardShortcuts(event: KeyboardEvent): void {
  if (event.altKey && event.shiftKey && event.code === HOTKEYS.keyS) {
    event.preventDefault();
    state.open ? performAction("close") : performAction("open");
  } else if (event.key === HOTKEYS.escape && state.open) {
    event.preventDefault();
    performAction("close");
  }
}

export function registerTampermonkeyMenuCommands(Studio: StudioRuntime): void {
  const win = window as Window & {
    GM_registerMenuCommand?: (name: string, fn: () => void) => void;
  };
  if (typeof win.GM_registerMenuCommand === "function") {
    win.GM_registerMenuCommand(MENU_COMMANDS.openDeck, () => Studio.services.deck?.open("saved"));
    win.GM_registerMenuCommand(MENU_COMMANDS.newSearch, newDraft);
    win.GM_registerMenuCommand(MENU_COMMANDS.cloudConfig, () => void CloudSync.configure());
  }
}

export function registerStudioListAccessService(Studio: StudioRuntime): void {
  Studio.services.listAccess = createListAccess(Studio, (q: string) =>
    Studio.services.searchAnchors?.nativeSearch(q),
  );
}

export function registerStudioCloudSyncService(Studio: StudioRuntime): void {
  Studio.services.cloud = {
    syncNow: async () => {
      await CloudSync.onAccountLoaded(state.account, state.accountGeneration);
      await saveState();
    },
    configure: CloudSync.configure,
  };
}

export function configureStudioSpaNavigation(Studio: StudioRuntime): void {
  Studio.navigate = (href: string) => {
    const target = new URL(href, location.origin);
    const anchor = Array.from(document.querySelectorAll<HTMLAnchorElement>(DOM_SELECTORS.linksWithHref)).find(
      (a) =>
        a.pathname === target.pathname &&
        a.search === target.search &&
        !a.closest(RODX_SELECTORS.studioOwnedElements),
    );
    if (anchor) {
      anchor.click();
    } else {
      location.assign(target.href);
    }
  };
}

export function initializeStudioListsModule(Studio: StudioRuntime): void {
  if (Studio.enabled("lists")) {
    createListsModule();
  }
}

export function setupStudioListTypeahead(Studio: StudioRuntime): void {
  installListTypeahead(Studio);
}

export function setupStudioRecommendationCleanup(Studio: StudioRuntime): void {
  installRecommendationCleanup(Studio);
}

export function bindListsDockEventEmitter(Studio: StudioRuntime): void {
  Studio.on("lists:dock", () => Studio.queue(STUDIO_JOBS.uiDock));
}

export function bindListsChangeEventEmitter(Studio: StudioRuntime): void {
  Studio.on("lists:changed", () => {
    Studio.queue(STUDIO_JOBS.uiDock);
    Studio.queue(STUDIO_JOBS.uiQuickActions);
    Studio.queue(STUDIO_JOBS.searchNavigation);
  });
}

export function bindListsSettingsEventEmitter(Studio: StudioRuntime): void {
  Studio.on(
    "lists:settings",
    ({ id, settings }: { id?: string; settings: { hideReposts?: boolean; media?: string } }) => {
      if (!id) {
        return;
      }
      const scope = "list:" + id;
      const mediaValue = settings.media;
      const mappedMedia = ["videos", "native"].includes(mediaValue || "")
        ? FEED_MEDIA_TYPES.video
        : mediaValue === "images"
          ? FEED_MEDIA_TYPES.image
          : mediaValue === "media"
            ? FEED_MEDIA_TYPES.media
            : FEED_MEDIA_TYPES.all;

      const config = {
        reposts: !settings.hideReposts,
        media: mappedMedia,
      };

      if (JSON.stringify(state.visual.feedFilters?.[scope]) === JSON.stringify(config)) {
        return;
      }
      state.visual.feedFilters = {
        ...state.visual.feedFilters,
        [scope]: config,
      };
      Studio.services.feedFilters?.publish();
      Studio.queue(STUDIO_JOBS.feedsFilters);
    },
  );
}

export function setupInterfaceHygieneModule(Studio: StudioRuntime): void {
  if (Studio.enabled(STUDIO_GROUPS.hygiene)) {
    Studio.services.interfaceHygiene?.install();
  }
}

export function resetDatabaseState(Studio: StudioRuntime): void {
  const state = lifecycle(Studio);
  clearTimeout(state.databaseSaveTimer);
  bootstrapLifecycle.delete(Studio);
}

export function setupDatabaseDirtyAutoSaveWatcher(Studio: StudioRuntime): void {
  const runtime = lifecycle(Studio);
  Studio.ctx?.onDispose(() => resetDatabaseState(Studio));
  Studio.on("database:dirty", () => {
    if (runtime.refreshingCloud) {
      return;
    }
    clearTimeout(runtime.databaseSaveTimer);
    runtime.databaseSaveTimer = setTimeout(() => {
      if (state.account) {
        void saveState().catch(console.warn);
      }
    }, RUNTIME_LIMITS.bootstrapDeckEvents.databaseSaveDebounceMs);
  });
}

export function registerCloudBackgroundSyncJob(Studio: StudioRuntime): void {
  const runtime = lifecycle(Studio);
  Studio.register(
    STUDIO_JOBS.cloudRefresh,
    async () => {
      if (!state.account || runtime.refreshingCloud) {
        return;
      }
      runtime.refreshingCloud = true;
      try {
        await CloudSync.onAccountLoaded(state.account, state.accountGeneration);
      } finally {
        runtime.refreshingCloud = false;
      }
    },
    { events: ["maintenance"], minMs: RUNTIME_LIMITS.bootstrapDeckEvents.cloudRefreshIntervalMs },
  );
}

export function setupVisibilityChangeCloudSyncTrigger(Studio: StudioRuntime): void {
  Studio.ctx?.listen(document, "visibilitychange", () => {
    if (!document.hidden) {
      Studio.queue(STUDIO_JOBS.cloudRefresh);
    }
  });
}

export function registerIdentityNavigationJob(Studio: StudioRuntime): void {
  Studio.register(STUDIO_JOBS.identityNavigation, tick, {
    minMs: RUNTIME_LIMITS.bootstrapDeckEvents.identityNavigationIntervalMs,
  });
}

export function registerDockRenderJob(Studio: StudioRuntime): void {
  Studio.register(
    STUDIO_JOBS.uiDock,
    () => {
      ensureDock();
      renderDock();
    },
    {
      minMs: RUNTIME_LIMITS.bootstrapDeckEvents.dockRefreshIntervalMs,
    },
  );
}

export function registerFeedFiltersScanJob(Studio: StudioRuntime): void {
  Studio.register(STUDIO_JOBS.feedsFilters, () => Studio.services.feedFilters?.scan(), {
    minMs: RUNTIME_LIMITS.bootstrapDeckEvents.feedFilterScanIntervalMs,
  });
}

export function registerSearchNavigationScanJob(Studio: StudioRuntime): void {
  Studio.register(STUDIO_JOBS.searchNavigation, () => Studio.services.searchAnchors?.scan(), {
    minMs: RUNTIME_LIMITS.bootstrapDeckEvents.searchNavigationIntervalMs,
  });
}

export function registerProfileListsScanJob(Studio: StudioRuntime): void {
  Studio.register(STUDIO_JOBS.profileLists, () => Studio.services.profileLists?.scan(), {
    group: STUDIO_GROUPS.profile,
    minMs: RUNTIME_LIMITS.bootstrapDeckEvents.profileListsScanIntervalMs,
  });
}

export function registerTweetEnhancementScanJob(Studio: StudioRuntime): void {
  Studio.register(
    STUDIO_JOBS.tweetsEnhance,
    () => {
      applyPostLimit();
      Studio.services.resultEnhancer?.scan();
    },
    {
      minMs: RUNTIME_LIMITS.bootstrapDeckEvents.tweetEnhancementIntervalMs,
    },
  );
}

export function registerLinksAndTelegramScanJob(Studio: StudioRuntime): void {
  Studio.register(
    STUDIO_JOBS.linksTelegram,
    () => {
      Relay.scan();
      ImmersiveDownload.scan();
      Relay.scanImmersive(ImmersiveDownload.current());
      DirectLinks.scan();
      Studio.services.socialAppLinks?.scan();
    },
    {
      group: STUDIO_GROUPS.links,
      minMs: RUNTIME_LIMITS.bootstrapDeckEvents.socialLinksScanIntervalMs,
    },
  );
}

export function registerNativeTranslationScanJob(Studio: StudioRuntime): void {
  Studio.register(STUDIO_JOBS.translationNative, () => Studio.services.nativeTranslation?.scan(), {
    group: STUDIO_GROUPS.translation,
    minMs: RUNTIME_LIMITS.bootstrapDeckEvents.nativeTranslationIntervalMs,
  });
}

export function registerMediaExperienceSetupJob(Studio: StudioRuntime): void {
  Studio.register(
    STUDIO_JOBS.mediaSetup,
    () => {
      Studio.services.seekPreviews?.scan();
      Studio.services.videoExperience?.scan();
      Studio.services.playerPreference?.scan();
      if (Studio.services.playerPreference?.needsRodX()) {
        Studio.services.videoTransport?.scan();
      }
      Studio.services.viewportPlayback?.scan();
      Studio.services.immersiveSwipe?.scan();
    },
    {
      group: STUDIO_GROUPS.media,
      events: ["dom", "route", "state", "maintenance", "media"],
      minMs: RUNTIME_LIMITS.bootstrapDeckEvents.mediaSetupIntervalMs,
    },
  );
}

export function registerLayoutTweetsAndChromeScanJob(Studio: StudioRuntime): void {
  Studio.register(
    STUDIO_JOBS.layoutTweets,
    () => {
      Studio.services.compactLayout?.scan();
      Studio.services.scrollChrome?.scan();
    },
    {
      group: STUDIO_GROUPS.layout,
      minMs: RUNTIME_LIMITS.bootstrapDeckEvents.quickActionsScanIntervalMs,
    },
  );
}

export function executeInitialIdentityTick(): void {
  tick();
}

export function startStudioRuntimeEngine(Studio: StudioRuntime): void {
  Studio.start();
}

// ============================================================================
// Funções de Inicialização (Referências Limpas)
// ============================================================================

export function bindTweetOpenGuard(Studio: StudioRuntime): void {
  Studio.ctx?.listen(document, "click", blockNativeTweetOpenOnClicks as EventListener, true);
}

export function bindCrossTabStorage(Studio: StudioRuntime): void {
  Studio.ctx?.listen(window, "storage", handleCrossTabStorageSynchronization as EventListener);
}

export function bindKeyboardShortcuts(Studio: StudioRuntime): void {
  Studio.ctx?.listen(window, "keydown", handleGlobalKeyboardShortcuts as EventListener);
}
