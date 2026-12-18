import { useRuntime as useScriptRuntime } from "@/core/runtime-scope.js";
import type { RuntimeStore } from "@/runtime/broto/runtime-store.js";
import type { StudioRuntime } from "@/userscripts/rodx-studio/core/studio-runtime.js";

const RODX_SERVICE = "rodx";

/** Resolves the RodX runtime from the active Broto owner; no singleton or parameter threading. */
export function useRuntime(): StudioRuntime;
export function useRuntime(namespace: string): RuntimeStore;
export function useRuntime(namespace?: string): StudioRuntime | RuntimeStore {
  if (namespace) {
    return useScriptRuntime(namespace);
  }
  const context = useScriptRuntime();
  const runtime = context.services[RODX_SERVICE];
  if (!runtime) {
    throw new Error("RodX runtime has not been initialized");
  }
  return runtime as StudioRuntime;
}

export function provideRodXRuntime(runtime: StudioRuntime): StudioRuntime {
  useScriptRuntime().services[RODX_SERVICE] = runtime;
  return runtime;
}
