import { useRuntime } from "@/core/runtime-context-react.js";
import type { Store } from "@/runtime/broto/store.js";
import type { StudioState } from "@/userscripts/rodx-studio/core/studio-runtime.js";

export type DeckState = Record<string, any>;

/** Reactive RodX root store, scoped by the owning userscript context. */
export function useStudioStore(): Store<StudioState> {
  return useRuntime("rodx-studio") as Store<StudioState>;
}

/** Immutable render snapshot of the RodX root store. */
export function useStudioSnapshot(): StudioState {
  return useStudioStore().snapshot();
}

/** Broto deck slice used by event handlers and component actions. */
export function useDeckStore(): Store<DeckState> {
  const runtime = useStudioStore();
  const deck = runtime.get("deck");
  if (!deck) {
    throw new Error("RodX deck store has not been initialized");
  }
  return deck as Store<DeckState>;
}

/** Immutable deck snapshot; use the store for mutations. */
export function useDeckSnapshot(): DeckState {
  return useDeckStore().snapshot();
}
