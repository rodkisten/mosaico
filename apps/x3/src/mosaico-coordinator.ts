import { identity } from "./channel";
import { accountId, read, save } from "./list-cache";
import { mosaicoListCatalog } from "./list-api";
import {
  hasMosaicoCredential,
  validateMosaicoCredential,
  mosaicoPages,
} from "./mosaico-client";
import { syncMosaicoList } from "./mosaico-sync";
import { uploadSnapshot, type Snapshot } from "./mosaico-refresh";

export type SyncPreferences = { enabled: boolean; intervalMinutes: number };
export type SyncState = {
  pending: string[];
  current: string | null;
  done: number;
  total: number;
  lastSuccess: number | null;
  error: string | null;
  failures?: number;
  retryAt?: number;
  listErrors?: Record<string, string>;
};
const initial: SyncState = {
  pending: [],
  current: null,
  done: 0,
  total: 0,
  lastSuccess: null,
  error: null,
};
export const syncEvent = "x3:mosaico:sync";
export const readSyncState = (account = accountId()) =>
  read("mosaico:sync-state", initial, account);
export const readSyncPreferences = (account = accountId()) =>
  read<SyncPreferences>(
    "mosaico:sync-preferences",
    { enabled: false, intervalMinutes: 15 },
    account,
  );
export async function setSyncPreferences(value: SyncPreferences) {
  if (
    !Number.isFinite(value.intervalMinutes) ||
    value.intervalMinutes < 5 ||
    value.intervalMinutes > 1440
  )
    throw Error("Intervalo inválido");
  await save("mosaico:sync-preferences", value);
}
export async function runMosaicoSync(ids?: string[]) {
  const account = accountId();
  if (!account || !navigator.locks)
    throw Error("Sessão ou bloqueio indisponível");
  return navigator.locks.request(
    "x3:mosaico:sync-queue:" + account,
    { ifAvailable: true },
    async (lock) => {
      if (!lock) throw Error("Sincronização em andamento");
      let state = await readSyncState(account);
      const persist = async (patch: Partial<SyncState>) => {
        state = { ...state, ...patch };
        await save("mosaico:sync-state", state, account);
        window.dispatchEvent(
          new CustomEvent(syncEvent, { detail: { account, state } }),
        );
      };
      try {
        await validateMosaicoCredential(account);
        const resumed = new Set<string>();
        for (const id of state.pending) {
          if (account !== accountId()) throw Error("Conta alterada");
          const pending = await read<{ snapshot: Snapshot } | null>(
            "mosaico:pending:" + id,
            null,
            account,
          );
          if (
            !pending?.snapshot ||
            pending.snapshot.ownerId !== account ||
            pending.snapshot.listId !== id
          )
            continue;
          await persist({
            current: id,
            done: 0,
            total: pending.snapshot.members.length,
          });
          try {
            await uploadSnapshot(account, pending.snapshot, () => {});
            resumed.add(id);
            const listErrors = { ...state.listErrors };
            delete listErrors[id];
            await persist({
              pending: state.pending.filter((item) => item !== id),
              current: null,
              done: pending.snapshot.members.length,
              lastSuccess: Date.now(),
              listErrors,
            });
          } catch (error) {
            await persist({
              current: null,
              listErrors: { ...state.listErrors, [id]: String(error) },
            });
          }
        }
        if (ids?.length === 0 && !state.pending.length) {
          await persist({ error: null, failures: 0, retryAt: 0 });
          return;
        }
        const signal = new AbortController().signal;
        const catalog = await mosaicoListCatalog(signal);
        if (account !== accountId()) throw Error("Conta alterada");
        const owned = new Set(
          catalog
            .filter((l) => l.ownerId === account && l.ownership === "owned")
            .map((l) => l.id),
        );
        const requested = (ids ?? [...owned]).filter((id) => !resumed.has(id));
        if (requested.some((id) => !owned.has(id)))
          throw Error("Lista não confirmada como própria");
        const pending = [...new Set([...state.pending, ...requested])];
        try {
          const remote = await mosaicoPages<{
            id: string;
            member_count: number;
            refreshed_at?: string | number | null;
          }>(account, "/lists");
          const byId = new Map(remote.map((row) => [row.id, row]));
          const local = new Map(catalog.map((row) => [row.id, row]));
          const priority = (id: string) => {
            const cloud = byId.get(id);
            const count = local.get(id)?.memberCount;
            if (!cloud || !cloud.refreshed_at) return 0;
            if (count !== undefined && count !== cloud.member_count) return 1;
            return 2;
          };
          pending.sort((a, b) => priority(a) - priority(b));
        } catch {
          // A failed comparison must not prevent the requested sync.
        }
        if (account !== accountId()) throw Error("Conta alterada");
        if (!pending.every((id) => /^\d{1,30}$/.test(id)))
          throw Error("Lista inválida");
        await persist({ pending, error: null });
        const attempted = new Set<string>();
        const listErrors = { ...state.listErrors };
        while (state.pending.some((id) => !attempted.has(id))) {
          signal.throwIfAborted();
          if (account !== accountId()) throw Error("Conta alterada");
          const id = state.pending.find((id) => !attempted.has(id))!;
          if (!owned.has(id)) {
            attempted.add(id);
            listErrors[id] = "Propriedade não confirmada; pendência preservada";
            await persist({ listErrors: { ...listErrors } });
            continue;
          }
          attempted.add(id);
          await persist({ current: id, done: 0, total: 0 });
          let latestProgress = { done: 0, total: 0 };
          let progressWrites = Promise.resolve();
          try {
            await syncMosaicoList(
              id,
              (done, total) => {
                latestProgress = { done, total };
                progressWrites = progressWrites
                  .then(() => persist(latestProgress))
                  .catch(() => {});
                window.dispatchEvent(
                  new CustomEvent(syncEvent, {
                    detail: { account, state: { ...state, done, total } },
                  }),
                );
              },
              signal,
              catalog,
            );
          } catch (error) {
            await progressWrites;
            signal.throwIfAborted();
            if (account !== accountId()) throw error;
            listErrors[id] =
              error instanceof Error ? error.message : String(error);
            await persist({ current: null, listErrors: { ...listErrors } });
            if (
              /X temporariamente limitado|X HTTP 429/.test(listErrors[id] ?? "")
            )
              throw error;
            continue;
          }
          await progressWrites;
          delete listErrors[id];
          await persist({
            ...latestProgress,
            pending: state.pending.filter((item) => item !== id),
            listErrors: { ...listErrors },
            current: null,
            lastSuccess: Date.now(),
            failures: 0,
            retryAt: 0,
          });
        }
        if (state.pending.length)
          throw Error(
            state.pending.length +
              " listas pendentes: " +
              Object.values(listErrors).join("; "),
          );
      } catch (error) {
        await persist({
          current: null,
          failures: (state.failures ?? 0) + 1,
          retryAt:
            Date.now() +
            Math.max(
              Number(String(error).match(/Aguarde (\d+) segundos/)?.[1] ?? 0) *
                1000,
              Math.min(3600000, 60000 * 2 ** Math.min(state.failures ?? 0, 6)),
            ) +
            Math.random() * 15000,
          error:
            error instanceof Error ? error.message : "Falha de sincronização",
        });
        throw error;
      }
    },
  );
}
export function installMosaicoAutoSync() {
  if (!identity.stable) return () => {};
  let active = false;
  const tick = async () => {
    if (active || !navigator.onLine) return;
    active = true;
    try {
      const account = accountId();
      if (!account || !(await hasMosaicoCredential(account))) return;
      const preferences = await readSyncPreferences(account);
      const state = await readSyncState(account);
      if (
        preferences.enabled &&
        Date.now() >= (state.retryAt ?? 0) &&
        (state.pending.length ||
          Date.now() - (state.lastSuccess ?? 0) >=
            preferences.intervalMinutes * 60000)
      )
        await runMosaicoSync(state.pending.length ? [] : undefined);
    } catch {
      // The queue retains its error and pending work for the next attempt.
    } finally {
      active = false;
    }
  };
  const timer = window.setInterval(() => void tick(), 60000);
  window.addEventListener("online", tick);
  void tick();
  return () => {
    window.clearInterval(timer);
    window.removeEventListener("online", tick);
  };
}

export async function enqueueMosaicoList(id: string) {
  if (!identity.stable) return;
  const account = accountId();
  if (!account || !/^\d+$/.test(id) || !navigator.locks) return;
  if (!(await hasMosaicoCredential(account))) return;
  await navigator.locks.request(
    "x3:mosaico:sync-queue:" + account,
    async () => {
      const state = await readSyncState(account);
      const next = { ...state, pending: [...new Set([...state.pending, id])] };
      await save("mosaico:sync-state", next, account);
      window.dispatchEvent(
        new CustomEvent(syncEvent, { detail: { account, state: next } }),
      );
    },
  );
  if (account !== accountId()) return;
  const preferences = await readSyncPreferences(account);
  const state = await readSyncState(account);
  if (
    preferences.enabled &&
    navigator.onLine &&
    Date.now() >= (state.retryAt ?? 0)
  ) {
    await runMosaicoSync([]).catch(() => {});
  }
}
