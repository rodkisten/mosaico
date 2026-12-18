import { bindRuntimeCallback, useRuntime } from "@/core/runtime-scope.js";
import { FeatureRegistry } from "@/runtime/broto/lifecycle.js";
import { emitRuntimeDiagnostic } from "@/runtime/diagnostic-events.js";
import { initializeDeckState } from "@/userscripts/rodx-studio/state/deck.js";
import { initializeDeckCloudSync } from "@/userscripts/rodx-studio/sync/cloud.js";
import { initializeDeckImmersiveDownload } from "@/userscripts/rodx-studio/media/download.tsx";
import { initializeDeckRelay } from "@/userscripts/rodx-studio/telegram/relay.tsx";
import { initializeDeckXRepost } from "@/userscripts/rodx-studio/tweets/publisher.tsx";
import { initializeDeckXClientLists } from "@/userscripts/rodx-studio/lists/client.js";
import { initializeDeckProfileLists } from "@/userscripts/rodx-studio/lists/profile.tsx";
import { initializeDeckFeedFilters } from "@/userscripts/rodx-studio/feeds/filters.tsx";
import { initializeDeckScrollChrome } from "@/userscripts/rodx-studio/layout/chrome.tsx";
import { initializeDeckCompactLayout } from "@/userscripts/rodx-studio/layout/tweets.tsx";
import { initializeDeckPreferences } from "@/userscripts/rodx-studio/ui/preferences.tsx";
import { initializeDeckDirectLinks } from "@/userscripts/rodx-studio/links/direct.js";
import { initializeDeckSocialAppLinks } from "@/userscripts/rodx-studio/links/social.tsx";
import { initializeDeckVideoTapGuard } from "@/userscripts/rodx-studio/media/gestures.tsx";
import { initializeDeckQuickRepost } from "@/userscripts/rodx-studio/tweets/quick-repost.js";
import { initializeDeckSeen } from "@/userscripts/rodx-studio/tweets/seen.js";
import { initializeDeckNativeTranslation } from "@/userscripts/rodx-studio/translation/native.js";
import { initializeDeckForeignTags } from "@/userscripts/rodx-studio/translation/foreign-tags.tsx";
import { initializeDeckVideoExperience } from "@/userscripts/rodx-studio/media/playback.js";
import { initializeDeckSeekPreviews } from "@/userscripts/rodx-studio/media/seek-preview.tsx";
import { initializeDeckPlayerPreference } from "@/userscripts/rodx-studio/media/player.tsx";
import { initializeDeckSearchAnchors } from "@/userscripts/rodx-studio/search/anchors.tsx";
import { initializeDeckVideoTransport } from "@/userscripts/rodx-studio/media/transport.tsx";
import { initializeDeckViewportPlayback } from "@/userscripts/rodx-studio/media/playback.js";
import { initializeDeckImmersiveSwipe } from "@/userscripts/rodx-studio/media/gestures.tsx";
import { initializeDeckNativeQueryTags } from "@/userscripts/rodx-studio/search/native-tags.js";
import { initializeDeckResultEnhancer } from "@/userscripts/rodx-studio/tweets/enhancer.tsx";
import { initializeDeckRodxToastTimer } from "@/userscripts/rodx-studio/ui/runtime.tsx";
import { initializeDeckDragDock } from "@/userscripts/rodx-studio/ui/dock.tsx";
import {
  bindTweetOpenGuard,
  bindCrossTabStorage,
  bindKeyboardShortcuts,
  registerTampermonkeyMenuCommands,
  registerStudioListAccessService,
  registerStudioCloudSyncService,
  configureStudioSpaNavigation,
  initializeStudioListsModule,
  setupStudioListTypeahead,
  setupStudioRecommendationCleanup,
  bindListsDockEventEmitter,
  bindListsChangeEventEmitter,
  bindListsSettingsEventEmitter,
  setupInterfaceHygieneModule,
  resetDatabaseState,
  setupDatabaseDirtyAutoSaveWatcher,
  registerCloudBackgroundSyncJob,
  setupVisibilityChangeCloudSyncTrigger,
  registerIdentityNavigationJob,
  registerDockRenderJob,
  registerFeedFiltersScanJob,
  registerSearchNavigationScanJob,
  registerProfileListsScanJob,
  registerTweetEnhancementScanJob,
  registerLinksAndTelegramScanJob,
  registerNativeTranslationScanJob,
  registerMediaExperienceSetupJob,
  registerLayoutTweetsAndChromeScanJob,
  executeInitialIdentityTick,
  startStudioRuntimeEngine,
} from "@/userscripts/rodx-studio/bootstrap/deck-events.js";
import { initializeDeckSelectionPopover } from "@/userscripts/rodx-studio/ui/selection.tsx";
import { initializeDeckXInterfaceHygiene } from "@/userscripts/rodx-studio/layout/hygiene.tsx";
import { initializeDeckSearchHistory } from "@/userscripts/rodx-studio/search/history.tsx";
import { initializeDeckQuickUI } from "@/userscripts/rodx-studio/ui/quick-actions.tsx";

// Only leaf controllers with no required bootstrap dependents are recoverable.
const optionalInitializers = new Set([
  initializeDeckDirectLinks,
  initializeDeckNativeTranslation,
]);

async function runInitializers(...initializers) {
  const ctx = useRuntime();
  const registry = new FeatureRegistry();
  const unsubscribe = registry.diagnostics.subscribe((event) => {
    emitRuntimeDiagnostic(document, {
      kind: event.phase === "failed" ? "error" : "lifecycle",
      script: "rodx-studio",
      source: "broto." + event.id,
      message:
        event.phase +
        (event.durationMs === undefined
          ? ""
          : " (" + event.durationMs.toFixed(1) + " ms)"),
    });
  });
  ctx.onDispose(() => {
    registry.dispose();
    unsubscribe();
  });
  let batchStarted = performance.now();
  for (const initialize of initializers) {
    if (ctx.signal.aborted) {
      throw new Error("RodX bootstrap disposed");
    }
    const source = "deck." + (initialize.name || "anonymous");
    emitRuntimeDiagnostic(document, {
      kind: "lifecycle",
      script: "rodx-studio",
      source,
      message: "Starting initializer",
    });
    try {
      if (optionalInitializers.has(initialize)) {
        const id = initialize.name;
        registry.register({
          id,
          scope: "global",
          priority: "interactive",
          setup(feature) {
            const service = initialize(feature.signal);
            const key =
              initialize === initializeDeckDirectLinks
                ? "directLinks"
                : "nativeTranslation";
            feature.onDispose(() => {
              if (ctx.services[key] === service) {
                delete ctx.services[key];
              }
            });
          },
        });
        await registry.activate(id);
      } else {
        bindRuntimeCallback(initialize, ctx)();
      }
      emitRuntimeDiagnostic(document, {
        kind: "lifecycle",
        script: "rodx-studio",
        source,
        message: "Initializer returned",
      });
    } catch (error) {
      emitRuntimeDiagnostic(document, {
        kind: "error",
        script: "rodx-studio",
        source,
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      });
      if (!optionalInitializers.has(initialize)) {
        throw error;
      }
      emitRuntimeDiagnostic(document, {
        kind: "warning",
        script: "rodx-studio",
        source,
        message: "Optional initializer failed; continuing deck startup",
      });
    }
    if (performance.now() - batchStarted >= 8) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      batchStarted = performance.now();
    }
  }
}

export function initializeDeck() {
  // Cada fase mantém a ordem histórica de inicialização do Deck.
  return runInitializers(
    // Configuração, estado e compilação.
    initializeDeckState,

    // GM, storage e sincronização.
    initializeDeckCloudSync,

    // Integrações e superfície do Deck.
    initializeDeckImmersiveDownload,
    initializeDeckRelay,
    initializeDeckXRepost,
    initializeDeckXClientLists,
    initializeDeckProfileLists,
    initializeDeckFeedFilters,
    initializeDeckScrollChrome,
    initializeDeckCompactLayout,
    initializeDeckPreferences,
    initializeDeckDirectLinks,
    initializeDeckSocialAppLinks,
    initializeDeckVideoTapGuard,
    initializeDeckQuickRepost,
    initializeDeckSeen,
    initializeDeckNativeTranslation,
    initializeDeckForeignTags,

    // Mídia, busca e aprimoramentos.
    initializeDeckVideoExperience,
    initializeDeckSeekPreviews,
    initializeDeckPlayerPreference,
    initializeDeckSearchAnchors,
    initializeDeckVideoTransport,
    initializeDeckViewportPlayback,
    initializeDeckImmersiveSwipe,
    initializeDeckNativeQueryTags,
    initializeDeckResultEnhancer,
    initializeDeckRodxToastTimer,
    initializeDeckDragDock,

    // Eventos legados e módulos finais.
    bindTweetOpenGuard,
    initializeDeckSelectionPopover,
    initializeDeckXInterfaceHygiene,
    initializeDeckSearchHistory,
    bindCrossTabStorage,
    bindKeyboardShortcuts,
    registerTampermonkeyMenuCommands,
    registerStudioListAccessService,
    registerStudioCloudSyncService,
    initializeDeckQuickUI,
    configureStudioSpaNavigation,
    initializeStudioListsModule,
    setupStudioListTypeahead,
    setupStudioRecommendationCleanup,
    bindListsDockEventEmitter,
    bindListsChangeEventEmitter,
    bindListsSettingsEventEmitter,
    setupInterfaceHygieneModule,
    resetDatabaseState,
    setupDatabaseDirtyAutoSaveWatcher,
    registerCloudBackgroundSyncJob,
    setupVisibilityChangeCloudSyncTrigger,
    registerIdentityNavigationJob,
    registerDockRenderJob,
    registerFeedFiltersScanJob,
    registerSearchNavigationScanJob,
    registerProfileListsScanJob,
    registerTweetEnhancementScanJob,
    registerLinksAndTelegramScanJob,
    registerNativeTranslationScanJob,
    registerMediaExperienceSetupJob,
    registerLayoutTweetsAndChromeScanJob,
    executeInitialIdentityTick,
    startStudioRuntimeEngine,
  );
}
