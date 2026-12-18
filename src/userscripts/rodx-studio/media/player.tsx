import { useRuntime } from "@/userscripts/rodx-studio/core/runtime.js";
import { NATIVE_X_SELECTORS, RODX_SELECTORS } from "@/selectors.js";
import { getDeckState } from "@/userscripts/rodx-studio/state/deck.js";

export interface PlayerPreferenceController {
  scan: () => void;
  needsRodX: () => boolean;
}

// Keep native video ownership until the installed VideoJS API has a verified
// adapter for existing X media elements. The RodX transport is the fallback.
export function initializeDeckPlayerPreference(): PlayerPreferenceController {
  const Studio = useRuntime();
  const state = getDeckState();
  const needsRodX = () =>
    state.visual.playerMode === "rodx" || state.visual.playerMode === "videojs";
  const controller = {
    needsRodX,
    scan() {
      for (const video of document.querySelectorAll<HTMLVideoElement>(
        NATIVE_X_SELECTORS.visiblePageVideos,
      )) {
        const wrapper =
          video.closest(NATIVE_X_SELECTORS.videoComponentWrappers) ||
          video.parentElement;
        wrapper
          ?.querySelectorAll<HTMLElement>(RODX_SELECTORS.videoTransport)
          .forEach((bar) => {
            bar.hidden = !needsRodX();
          });
      }
    },
  };
  Studio.services.playerPreference = controller;
  return controller;
}
