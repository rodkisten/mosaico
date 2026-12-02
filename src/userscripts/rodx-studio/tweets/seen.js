import { useRuntime } from "@/userscripts/rodx-studio/core/runtime.js";
import { RUNTIME_LIMITS } from "@/config/runtime.js";
import { PREFIX } from "@/userscripts/rodx-studio/config/search.js";
import { getDeckState } from "@/userscripts/rodx-studio/state/deck.js";
import { storage } from "@/userscripts/rodx-studio/storage/persistence.js";
export function initializeDeckSeen() {
  const Studio = useRuntime();
  const state = getDeckState();
  const seen = (() => {
    const key = (account) => PREFIX + "viewed:" + account;
    let savedVersion = 0;
    const signal = Studio.ctx.signal;
    Studio.ctx.onDispose(() => {
      ++savedVersion;
      clearTimeout(state.seenSaveTimer);
      state.readObserver?.disconnect();
      state.readTimers.forEach(clearTimeout);
      state.readTimers.clear();
    });
    async function load(account) {
      if (!account) {
        return;
      }
      state.seenAccount = account;
      let value = null;
      try {
        value = await storage.get(key(account));
      } catch (_) {}
      if (!value) {
        try {
          value = JSON.parse(localStorage.getItem(key(account)) || "null");
        } catch (_) {}
      }
      if (signal.aborted || state.account !== account) {
        return;
      }
      state.seen = new Map(
        (Array.isArray(value) ? value : [])
          .filter((a) => Array.isArray(a) && /^\d{5,25}$/.test(a[0]))
          .slice(-10000),
      );
    }
    function flushSoon() {
      if (signal.aborted) {
        return;
      }
      clearTimeout(state.seenSaveTimer);
      const version = ++savedVersion;
      state.seenSaveTimer = setTimeout(async () => {
        if (signal.aborted || version !== savedVersion || !state.account) {
          return;
        }
        const account = state.account;
        const entries = [...state.seen.entries()].slice(-10000);
        try {
          localStorage.setItem(key(account), JSON.stringify(entries));
        } catch (_) {}
        try {
          await storage.set(key(account), entries);
        } catch (e) {
          console.warn("[RodX] Vistos preservados localmente", e);
        }
      }, RUNTIME_LIMITS.tweetsSeen.flushSoonDelayMs);
    }
    function mark(id) {
      if (signal.aborted || !state.account || !id || state.seen.has(id)) {
        return;
      }
      const at = Date.now();
      state.seen.set(id, at);
      Studio.services.cloudSync?.markSeen(state.account, id, at);
      if (state.seen.size > 10000) {
        state.seen.delete(state.seen.keys().next().value);
      }
      flushSoon();
    }
    return Object.freeze({
      load,
      mark,
      flushSoon,
    });
  })();
  Studio.services.seen = seen;
  return seen;
}
