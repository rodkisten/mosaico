import { useRuntime } from "@/userscripts/rodx-studio/core/runtime.js";
import { DOM_SELECTORS } from "@/selectors.js";
import { NATIVE_X_SELECTORS as XDOM } from "@/selectors.js";
import { getDeckState } from "@/userscripts/rodx-studio/state/deck.js";

export function initializeDeckNativeTranslation(signal) {
  const Studio = useRuntime();
  const state = getDeckState();
  const controller = (() => {
    let lastScan = 0,
      lastClick = 0;
    const attempted = new WeakSet();
    const LABEL =
      /^(?:translate(?:\s+(?:post|tweet))?|traduzir(?:\s+(?:post|publica[cç][aã]o|tweet))?|traducir(?:\s+(?:post|publicaci[oó]n|tweet))?)$/i;
    function scan() {
      if (signal?.aborted || !state.visual.translatePosts || !document.body) {
        return;
      }
      const now = Date.now();
      if (now - lastScan < 1100 || now - lastClick < 800) {
        return;
      }
      lastScan = now;
      for (const article of Studio.dom.nodes(XDOM.tweet)) {
        const r = article.getBoundingClientRect();
        if (r.bottom < 0 || r.top > innerHeight + 160) {
          continue;
        }
        for (const el of article.querySelectorAll(
          DOM_SELECTORS.clickableActions,
        )) {
          if (
            attempted.has(el) ||
            !LABEL.test(
              (el.innerText || el.textContent || "")
                .trim()
                .replace(/\s+/g, " "),
            )
          ) {
            continue;
          }
          attempted.add(el);
          lastClick = now;
          // Use the X-provided translation, not an invented translation overlay.
          try {
            el.click();
          } catch (error) {
            console.debug("[RodX] Tradução nativa indisponível:", error);
          }
          return;
        }
      }
    }
    return {
      scan,
    };
  })();
  Studio.services.nativeTranslation = controller;
  return controller;
}
