import tokens from "@/styles/tokens.css?inline";
import { captureDiagnostic } from "@/runtime/diagnostics.js";
import { emitRuntimeDiagnostic } from "@/runtime/diagnostic-events.js";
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
type RodXLease = { readonly signal: AbortSignal };

const DOCK_ACTIONS = {
  saved: { id: "saved", label: "Pesquisas", panel: "saved" as const },
  editor: { id: "editor", label: "Editor", panel: "editor" as const },
  presets: { id: "presets", label: "Presets", panel: "presets" as const },
  settings: {
    id: "rodx-settings",
    label: "Preferências do X",
    panel: "visual" as const,
  },
  filters: { id: "rodx-feed-filters", label: "Filtros do feed" },
} as const;

// Tipagem global estrita para window
declare global {
  interface Window {
    [WINDOW_RODX_FLAG]?: boolean | RodXLease;
  }
}

// ============================================================================
// Funções Auxiliares Semânticas
// ============================================================================
function hasRodXAlreadyStarted(win: Window & typeof globalThis): boolean {
  const lease = win[WINDOW_RODX_FLAG];
  return (
    lease === true ||
    (typeof lease === "object" && lease !== null && !lease.signal.aborted)
  );
}

function markRodXAsStarted(
  win: Window & typeof globalThis,
  ctx: ScriptContext,
): RodXLease {
  const lease = { signal: ctx.signal };
  win[WINDOW_RODX_FLAG] = lease;
  return lease;
}

function releaseRodXLease(
  win: Window & typeof globalThis,
  lease: RodXLease,
): void {
  try {
    if (win[WINDOW_RODX_FLAG] !== lease) {
      return;
    }
    const descriptor = Object.getOwnPropertyDescriptor(win, WINDOW_RODX_FLAG);
    if (!descriptor || descriptor.configurable) {
      Reflect.deleteProperty(win, WINDOW_RODX_FLAG);
      return;
    }
    if ("writable" in descriptor && descriptor.writable) {
      win[WINDOW_RODX_FLAG] = undefined;
    }
  } catch {
    // Tampermonkey/Safari window proxies can reject deleteProperty even for expandos.
    // Cleanup must never hide the original RodX bootstrap failure.
    try {
      win[WINDOW_RODX_FLAG] = undefined;
    } catch {}
  }
}

function scheduleDeckInitialization(ctx: ScriptContext): Promise<void> {
  if (document.readyState !== "loading") {
    return initializeDeck();
  }
  return new Promise<void>((resolve, reject) => {
    ctx.listen(
      document,
      "DOMContentLoaded",
      bindRuntimeCallback(() => {
        try {
          void initializeDeck().then(resolve, reject);
        } catch (error) {
          reject(error);
        }
      }, ctx),
      { once: true },
    );
    ctx.onDispose(() =>
      reject(new Error("RodX disposed before deck initialization")),
    );
  });
}

function registerStudioDockActions(
  ctx: ScriptContext,
  studio: StudioRuntime,
): void {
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
  const lease = markRodXAsStarted(window, ctx);
  const cleanup = () => {
    if (window[WINDOW_RODX_FLAG] !== lease) {
      return;
    }
    releaseRodXLease(window, lease);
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
    configureSharedMount((component, target) =>
      ui.mountReact(component, target),
    );
    stage = "network";
    const studio = initializeNetwork();
    stage = "deck";
    await scheduleDeckInitialization(ctx);
    if (ctx.signal.aborted || window[WINDOW_RODX_FLAG] !== lease) {
      throw new Error("RodX bootstrap lost its runtime lease");
    }
    emitRuntimeDiagnostic(document, {
      kind: "lifecycle",
      script: "rodx-studio",
      source: "rodx.ready",
      message: "RodX bootstrap completed",
    });
    return studio;
  } catch (error) {
    captureDiagnostic(error, `rodx.bootstrap.${stage}`, "rodx-studio");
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
