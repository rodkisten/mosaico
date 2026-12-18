import { useRuntime } from "@/core/runtime-context-react.js";
import type { StudioRuntime } from "@/userscripts/rodx-studio/core/studio-runtime.js";

/** Returns the Studio instance owned by the current userscript lifecycle. */
export function useStudioRuntime(): StudioRuntime {
  const context = useRuntime();
  const runtime = context.services?.rodx as StudioRuntime | undefined;
  if (!runtime) {
    throw new Error("RodX runtime has not been initialized");
  }
  return runtime;
}
