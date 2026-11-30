import { createContext, useContext, type ReactNode } from "react";
import type { StudioRuntime } from "@/userscripts/rodx-studio/core/studio-runtime.js";

const StudioScope = createContext<StudioRuntime | undefined>(undefined);

export function StudioProvider({ runtime, children }: { runtime: StudioRuntime; children?: ReactNode }) {
  return <StudioScope.Provider value={runtime}>{children}</StudioScope.Provider>;
}

/** Returns the Studio instance owned by the current userscript lifecycle. */
export function useStudioRuntime(): StudioRuntime {
  const runtime = useContext(StudioScope);
  if (!runtime) {
    throw new Error("RodX components require StudioProvider");
  }
  return runtime;
}
