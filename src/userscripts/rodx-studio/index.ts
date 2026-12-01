import tokens from "@/styles/tokens.css?inline";
import { ScriptContext } from "@/core/runtime";
import { bindRuntimeCallback, useRuntime } from "@/core/runtime-scope.js";
import { initializeNetwork } from "@/userscripts/rodx-studio/bootstrap/network.js";
import { initializeDeck } from "@/userscripts/rodx-studio/bootstrap/initializeDeck.js";
import {
  configureSharedMount,
  disposeAllViews,
  disposeRodxToast,
} from "@/userscripts/rodx-studio/ui/runtime.tsx";
import type { StudioRuntime } from "@/userscripts/rodx-studio/core/studio-runtime.js";

// ============================================================================
// Constantes Semânticas
// ============================================================================
const WINDOW_RODX_FLAG = "__rodxStudioV3";

const DOCK_ACTIONS = {
  saved: { id: "saved", label: "Pesquisas", panel: "saved" as const },
  editor: { id: "editor", label: "Editor", panel: "editor" as const },
  presets: { id: "presets", label: "Presets", panel: "presets" as const },
  settings: { id: "rodx-settings", label: "Preferências do X", panel: "visual" as const },
  filters: { id: "rodx-feed-filters", label: "Filtros do feed" },
} as const;

// Tipagem global estrita para window
declare global {
  interface Window {
    [WINDOW_RODX_FLAG]?: boolean;
  }
}

// ============================================================================
// Funções Auxiliares Semânticas
// ============================================================================
function hasRodXAlreadyStarted(win: Window & typeof globalThis): boolean {
  return Boolean(win[WINDOW_RODX_FLAG]);
}

function markRodXAsStarted(win: Window & typeof globalThis): void {
  win[WINDOW_RODX_FLAG] = true;
}

function scheduleDeckInitialization(ctx: ScriptContext): Promise<void> {
  if (document.readyState !== "loading") {
    initializeDeck();
    return Promise.resolve();
  }
  return new Promise<void>((resolve, reject) => {
    ctx.listen(
      document,
      "DOMContentLoaded",
      bindRuntimeCallback(() => {
        try {
          initializeDeck();
          resolve();
        } catch (error) {
          reject(error);
        }
      }, ctx),
      { once: true },
    );
    ctx.onDispose(() => reject(new Error("RodX disposed before deck initialization")));
  });
}

function registerStudioDockActions(ctx: ScriptContext, studio: StudioRuntime): void {
  ctx.dock?.register([
    {
      id: DOCK_ACTIONS.saved.id,
      label: DOCK_ACTIONS.saved.label,
      run: () => studio.services.deck?.open(DOCK_ACTIONS.saved.panel),
    },
    {
      id: DOCK_ACTIONS.editor.id,
      label: DOCK_ACTIONS.editor.label,
      run: () => studio.services.deck?.open(DOCK_ACTIONS.editor.panel),
    },
    {
      id: DOCK_ACTIONS.presets.id,
      label: DOCK_ACTIONS.presets.label,
      run: () => studio.services.deck?.open(DOCK_ACTIONS.presets.panel),
    },
    {
      id: DOCK_ACTIONS.settings.id,
      label: DOCK_ACTIONS.settings.label,
      run: () => studio.services.deck?.open(DOCK_ACTIONS.settings.panel),
    },
    {
      id: DOCK_ACTIONS.filters.id,
      label: DOCK_ACTIONS.filters.label,
      run: () => studio.services.preferences?.filters(),
    },
  ]);
}

// ============================================================================
// Funções Públicas (Pontos de Referência / Entrada)
// ============================================================================
export async function startRodX(): Promise<StudioRuntime | undefined> {
  const ctx = useRuntime();
  if (hasRodXAlreadyStarted(window)) {
    return undefined;
  }
  if (!ctx.ui) {
    throw new Error("RodX requires the shared UI runtime");
  }
  const ui = ctx.ui;
  markRodXAsStarted(window);
  const cleanup = () => {
    delete window[WINDOW_RODX_FLAG];
    try {
      disposeRodxToast();
    } finally {
      disposeAllViews();
    }
  };
  ctx.onDispose(cleanup);
  let stage = "styles";
  try {
    ui.pageStyle(tokens, { id: "rodx-design-tokens" });
    stage = "network";
    const studio = initializeNetwork();
    stage = "shared mount";
    configureSharedMount((component, target) => ui.mountReact(component, target));
    stage = "deck";
    await scheduleDeckInitialization(ctx);
    return studio;
  } catch (error) {
    console.error("[RodX bootstrap]", stage, error);
    cleanup();
    throw error;
  }
}

export default {
  async init(): Promise<void> {
    const ctx = useRuntime();
    const studio = await startRodX();
    if (studio) {
      registerStudioDockActions(ctx, studio);
    }
  },
};
