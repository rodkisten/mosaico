import { bindRuntimeCallback } from "@/core/runtime-scope.js";
import { useRuntime } from "@/userscripts/rodx-studio/core/runtime.js";
import { RUNTIME_LIMITS } from "@/config/runtime.js";
import { PREFIX } from "@/userscripts/rodx-studio/config/search.js";
import { getDeckState } from "@/userscripts/rodx-studio/state/deck.js";
import { normalizeVisual } from "@/userscripts/rodx-studio/state/deck.js";
import {
  gmAvailable,
  recoveryWrite,
  storage,
} from "@/userscripts/rodx-studio/storage/persistence.js";
import {
  normalizedPreset,
  normalizedSearch,
} from "@/userscripts/rodx-studio/storage/persistence.js";
import { repaint } from "@/userscripts/rodx-studio/ui/dock.tsx";
import { showRodxToast } from "@/userscripts/rodx-studio/ui/runtime.tsx";

export function initializeDeckCloudSync() {
  const state = getDeckState();
  const Studio = useRuntime();
  const notify = bindRuntimeCallback(showRodxToast, Studio.ctx);
  const render = bindRuntimeCallback(repaint, Studio.ctx);
  const cloudSync = (() => {
    const STORAGE_KEY = PREFIX + "personal-cloud-v1";
    const API = "https://xtelegram-cf.migos.club/rodx/v1";
    let configPromise = null;
    let revision = new Map();
    let timers = new Map();
    let running = new Map();
    const signal = Studio.ctx.signal;
    Studio.ctx.onDispose(() => {
      timers.forEach(clearTimeout);
      timers.clear();
      running.clear();
    });
    const config = () => {
      if (!configPromise) {
        configPromise = gmAvailable
          ? storage.get(STORAGE_KEY).catch(() => null)
          : Promise.resolve(null);
      }
      return configPromise;
    };
    async function request(method, path, body) {
      const cfg = await config();
      if (signal.aborted) {
        throw new DOMException("Runtime disposed", "AbortError");
      }
      if (!cfg?.token) {
        return null;
      }
      const gm =
        typeof GM_xmlhttpRequest === "function"
          ? GM_xmlhttpRequest
          : typeof GM !== "undefined" && typeof GM.xmlHttpRequest === "function"
            ? GM.xmlHttpRequest.bind(GM)
            : null;
      if (!gm) {
        throw new Error("GM_xmlhttpRequest indisponível para sincronização");
      }
      return new Promise((resolve, reject) => {
        let handle;
        let settled = false;
        const finish = (callback, value) => {
          if (settled) {
            return;
          }
          settled = true;
          signal.removeEventListener("abort", abort);
          callback(value);
        };
        const abort = () => {
          finish(reject, new DOMException("Runtime disposed", "AbortError"));
          handle?.abort?.();
        };
        if (signal.aborted) {
          abort();
          return;
        }
        signal.addEventListener("abort", abort, { once: true });
        try {
          handle = gm({
            method,
            url: API + path,
            headers: {
              Authorization: "Bearer " + cfg.token,
              "Content-Type": "application/json",
            },
            data: body == null ? undefined : JSON.stringify(body),
            timeout: RUNTIME_LIMITS.syncCloud.requestTimeout,
            onload: (response) => {
              let data;
              try {
                data = JSON.parse(response.responseText || "{}");
              } catch (_) {
                finish(reject, new Error("Resposta não JSON do relay"));
                return;
              }
              if (response.status >= 200 && response.status < 300) {
                finish(resolve, data);
              } else {
                const error = new Error(
                  data.error || `Relay HTTP ${response.status}`,
                );
                error.status = response.status;
                error.remote = data;
                finish(reject, error);
              }
            },
            onerror: () => finish(reject, new Error("Sem conexão com o relay")),
            ontimeout: () =>
              finish(
                reject,
                new Error("Tempo limite de sincronização excedido"),
              ),
            onabort: () =>
              finish(reject, new DOMException("Request aborted", "AbortError")),
          });
          if (signal.aborted) {
            handle?.abort?.();
          }
        } catch (error) {
          finish(reject, error);
        }
      });
    }
    async function configure() {
      if (!gmAvailable) {
        notify("Ative o GM Storage para usar a nuvem", "error");
        return;
      }
      const cfg = await config();
      if (signal.aborted) {
        return;
      }
      const token = prompt(
        "Chave pessoal RodX (rodx_…); deixe vazio para desativar",
        cfg?.token || "",
      );
      if (token == null) {
        return;
      }
      if (token.trim() && !/^rodx_[A-Za-z0-9_-]{30,}$/.test(token.trim())) {
        notify("A chave pessoal deve começar com rodx_", "error");
        return;
      }
      const old = configPromise;
      configPromise = Promise.resolve(
        token.trim()
          ? {
              token: token.trim(),
            }
          : null,
      );
      try {
        if (token.trim()) {
          await request("GET", "/me");
        }
        await storage.set(
          STORAGE_KEY,
          token.trim()
            ? {
                token: token.trim(),
              }
            : null,
        );
        if (signal.aborted) {
          return;
        }
        revision.clear();
        notify(token.trim() ? "Nuvem pessoal conectada" : "Nuvem desativada");
        if (token.trim() && state.account) {
          void onAccountLoaded(state.account, state.accountGeneration);
        }
      } catch (error) {
        configPromise = old;
        if (signal.aborted) {
          return;
        }
        notify(`Falha de autenticação: ${error.message}`, "error");
      }
    }
    function queueSnapshot(payload) {
      if (signal.aborted || !payload?.account) {
        return;
      }
      const account = payload.account;
      clearTimeout(timers.get(account));
      timers.set(
        account,
        setTimeout(() => {
          timers.delete(account);
          if (signal.aborted) {
            return;
          }
          void sendSnapshot(account, payload).catch((error) => {
            if (signal.aborted) {
              return;
            }
            console.warn("[RodX cloud] Backup local preservado:", error);
            state.storageWarning = `Sincronização não concluída: ${error.message}. Dados locais preservados.`;
          });
        }, RUNTIME_LIMITS.syncCloud.queueSnapshotDelayMs),
      );
    }
    async function sendSnapshot(account, payload) {
      const cfg = await config();
      if (signal.aborted || !cfg?.token) {
        return;
      }
      const prev = running.get(account) || Promise.resolve();
      const next = prev
        .catch(() => {})
        .then(async () => {
          if (signal.aborted) {
            return;
          }
          if (!revision.has(account)) {
            // Never overwrite a remote snapshot before observing its revision.
            await onAccountLoaded(account, state.accountGeneration);
          }
          if (signal.aborted || !revision.has(account)) {
            return;
          }
          try {
            const database = await Studio.services.lists?.exportDatabase();
            if (signal.aborted) {
              return;
            }
            const result = await request("PUT", "/snapshot", {
              account,
              baseRevision: revision.get(account),
              data: {
                ...payload,
                studioDatabase: database,
                runtimePreferences: { ...Studio.config },
              },
            });
            if (signal.aborted || !result) {
              return;
            }
            revision.set(account, result.revision);
            const verified = await request(
              "GET",
              `/snapshot?account=${encodeURIComponent(account)}`,
            );
            if (
              database &&
              (!verified?.data?.studioDatabase ||
                verified.data.studioDatabase.members?.length !==
                  database.members.length)
            ) {
              throw new Error(
                "O relay não confirmou o banco completo. Cópia local preservada.",
              );
            }
          } catch (error) {
            if (error.status === 409) {
              // The remote copy changed. Keep both copies for manual reconciliation;
              // never blindly apply a stale full-snapshot overwrite.
              try {
                localStorage.setItem(
                  PREFIX + "cloud-conflict:" + account,
                  JSON.stringify({
                    local: payload,
                    remote: error.remote,
                    time: Date.now(),
                  }),
                );
              } catch (_) {}
              if (!signal.aborted && state.account === account) {
                notify("Conflito na nuvem: cópia local preservada", "error");
              }
            }
            throw error;
          }
        });
      running.set(account, next);
      try {
        await next;
      } finally {
        if (running.get(account) === next) {
          running.delete(account);
        }
      }
    }
    async function reconcileHistory(account) {
      const searchHistory = Studio.services.searchHistory;
      if (!searchHistory?.importRemote) {
        return;
      }
      let offset = 0;
      for (
        let i = 0;
        i < 1000 && !signal.aborted && state.account === account;
        i++
      ) {
        const remote = await request(
          "GET",
          `/history?account=${encodeURIComponent(account)}&limit=500&offset=${offset}`,
        );
        if (signal.aborted || state.account !== account || !remote) {
          return;
        }
        await searchHistory.importRemote(account, remote.entries || []);
        if (!remote.hasMore) {
          break;
        }
        offset = remote.nextOffset;
      }
      // Upload current local history after remote merge. Batched, idempotent.
      offset = 0;
      for (
        let i = 0;
        i < 1000 && !signal.aborted && state.account === account;
        i++
      ) {
        const local = await searchHistory.exportPage(account, offset, 100);
        if (signal.aborted || state.account !== account || !local.rows.length) {
          break;
        }
        await request("POST", "/history", {
          account,
          entries: local.rows,
        });
        offset += local.rows.length;
        if (!local.more) {
          break;
        }
      }
    }
    async function reconcileSeen(account) {
      let offset = 0;
      for (
        let i = 0;
        i < 100 && !signal.aborted && state.account === account;
        i++
      ) {
        const result = await request(
          "GET",
          `/seen?account=${encodeURIComponent(account)}&limit=1000&offset=${offset}`,
        );
        if (signal.aborted || state.account !== account || !result) {
          return;
        }
        const entries = result.entries || [];
        if (signal.aborted || state.account !== account) {
          return;
        }
        for (const row of entries) {
          if (!state.seen.has(row.id)) {
            state.seen.set(row.id, row.at);
          }
        }
        if (entries.length < 1000) {
          break;
        }
        offset += entries.length;
      }
      Studio.services.seen?.flushSoon();
      const local = [...state.seen.entries()];
      for (
        let i = 0;
        i < local.length && !signal.aborted && state.account === account;
        i += 100
      ) {
        await request("POST", "/seen", {
          account,
          entries: local.slice(i, i + 100).map(([id, at]) => ({
            id,
            at,
          })),
        });
      }
    }
    async function onAccountLoaded(account, generation) {
      if (!account || !(await config())?.token) {
        return;
      }
      try {
        const remote = await request(
          "GET",
          `/snapshot?account=${encodeURIComponent(account)}`,
        );
        if (
          signal.aborted ||
          !remote ||
          state.account !== account ||
          state.accountGeneration !== generation
        ) {
          return;
        }
        revision.set(account, remote.revision);
        const local = await storage.get(PREFIX + account).catch(() => null);
        if (
          signal.aborted ||
          state.account !== account ||
          state.accountGeneration !== generation
        ) {
          return;
        }
        if (remote.data) {
          const remoteTime = Date.parse(remote.data.updatedAt || "") || 0;
          const localTime = Date.parse(local?.updatedAt || "") || 0;
          if (remoteTime > localTime) {
            if (
              local &&
              localTime &&
              JSON.stringify(local) !== JSON.stringify(remote.data)
            ) {
              try {
                localStorage.setItem(
                  PREFIX + "cloud-before-import:" + account,
                  JSON.stringify(local),
                );
              } catch (_) {
                /* Recoverable through GM Storage if space is full. */
              }
            }
            // Only accepted after the account/generation checks above.
            state.searches = (remote.data.searches || [])
              .map(normalizedSearch)
              .filter(Boolean);
            state.presets = (remote.data.presets || [])
              .map(normalizedPreset)
              .filter(Boolean);
            state.visual = normalizeVisual(remote.data.visual);
            if (remote.data.studioDatabase) {
              await Studio.services.lists?.importDatabase(
                remote.data.studioDatabase,
              );
            }
            if (
              signal.aborted ||
              state.account !== account ||
              state.accountGeneration !== generation
            ) {
              return;
            }
            if (remote.data.runtimePreferences) {
              Studio.configure(remote.data.runtimePreferences);
            }
            state.selectionList = (remote.data.selectionList || []).slice(
              0,
              150,
            );
            if (remote.data.relayPreferences) {
              await Studio.services.relay?.applyPreferences(
                account,
                remote.data.relayPreferences,
              );
            }
            await storage.set(PREFIX + account, remote.data);
            recoveryWrite(PREFIX + account, remote.data);
            if (
              !signal.aborted &&
              state.account === account &&
              state.accountGeneration === generation
            ) {
              render();
            }
          } else if (local && localTime > remoteTime) {
            queueSnapshot(local);
          }
        } else if (local?.searches && !running.has(account)) {
          queueSnapshot(local);
        }
        // History and seen are independent from the snapshot and never truncated.
        void reconcileHistory(account).catch((err) =>
          console.warn("[RodX cloud history]", err),
        );
        void reconcileSeen(account).catch((err) =>
          console.warn("[RodX cloud seen]", err),
        );
      } catch (error) {
        if (signal.aborted) {
          return;
        }
        console.warn("[RodX cloud] Sem conexão; usando dados locais:", error);
        if (state.account === account) {
          state.storageWarning = `Nuvem indisponível: ${error.message}`;
        }
      }
    }
    function recordHistory(account, entry) {
      void request("POST", "/history", {
        account,
        entries: [entry],
      }).catch(() => {});
    }
    function markSeen(account, id, at) {
      void request("POST", "/seen", {
        account,
        entries: [
          {
            id,
            at,
          },
        ],
      }).catch(() => {});
    }
    return Object.freeze({
      configure,
      queueSnapshot,
      onAccountLoaded,
      recordHistory,
      markSeen,
    });
  })();
  Studio.services.cloudSync = cloudSync;
  return cloudSync;
}
