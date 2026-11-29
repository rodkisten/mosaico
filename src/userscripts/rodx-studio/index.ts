import tokens from "../../styles/tokens.css?inline";
import { Studio } from "./core/studio-runtime.js";
import { ScriptContext } from "../../core/runtime";
import { initializeNetwork } from "./bootstrap/network.js";
import { initializeDeck } from "./bootstrap/initializeDeck.js";
import { openPanel, Preferences } from "./ui/preferences.js";
import { configureSharedMount, disposeAllViews } from "./ui/runtime.tsx";
import { disposeRodxToast } from "./ui/runtime.tsx";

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

function scheduleDeckInitialization(ctx: ScriptContext): void {
  if (document.readyState === "loading") {
    ctx.listen(
      document,
      "DOMContentLoaded",
      () => {
        try {
          initializeDeck();
        } catch (error) {
          delete window[WINDOW_RODX_FLAG];
          console.error("[RodX bootstrap] deck", error);
          throw error;
        }
      },
      { once: true },
    );
  } else {
    initializeDeck();
  }
}

function registerStudioDockActions(ctx: ScriptContext): void {
  ctx.dock?.register([
    {
      id: DOCK_ACTIONS.saved.id,
      label: DOCK_ACTIONS.saved.label,
      run: () => openPanel(DOCK_ACTIONS.saved.panel),
    },
    {
      id: DOCK_ACTIONS.editor.id,
      label: DOCK_ACTIONS.editor.label,
      run: () => openPanel(DOCK_ACTIONS.editor.panel),
    },
    {
      id: DOCK_ACTIONS.presets.id,
      label: DOCK_ACTIONS.presets.label,
      run: () => openPanel(DOCK_ACTIONS.presets.panel),
    },
    {
      id: DOCK_ACTIONS.settings.id,
      label: DOCK_ACTIONS.settings.label,
      run: () => openPanel(DOCK_ACTIONS.settings.panel),
    },
    { id: DOCK_ACTIONS.filters.id, label: DOCK_ACTIONS.filters.label, run: () => Preferences?.filters() },
  ]);
}

// ============================================================================
// Funções Públicas (Pontos de Referência / Entrada)
// ============================================================================
export function startRodX(ctx: ScriptContext): void {
  if (hasRodXAlreadyStarted(window)) {
    return;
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
    stage = "shared mount";
    configureSharedMount((component, target) => ui.mountReact(component, target));
    stage = "context";
    Studio.ctx = ctx;
    stage = "network";
    initializeNetwork();
    stage = "deck";
    scheduleDeckInitialization(ctx);
  } catch (error) {
    console.error("[RodX bootstrap]", stage, error);
    cleanup();
    throw error;
  }
}

export default {
  init(ctx: ScriptContext): void {
    registerStudioDockActions(ctx);
    startRodX(ctx);
  },
};
