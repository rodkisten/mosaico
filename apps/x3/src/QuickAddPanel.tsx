import type { CSSProperties as TailwindCSSProperties } from "react";
import type { CSSProperties as VirtualCSSProperties } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useState, useRef } from "react";
import { accountId, read, save, type List } from "./list-cache";
import { frecency } from "./frecency";
import type { MembershipSession } from "./membership-session";
import {
  readMembershipOutbox,
  persistMembershipOperation,
} from "./membership-outbox-store";
import type { MembershipOperation } from "./membership-outbox";
import {
  optimisticMembership,
  type MembershipIntent,
} from "./membership-intents";
import { readUsage, type UsageMap } from "./frecency-store";
import { profileListSlots } from "./list-api";

const durableMembershipEnabled = true;

// ============================================================================
// 🚨 AGENT: REFATORAÇÃO CRÍTICA — QUEBRAR `QuickAddPanel` 🚨
// Motivo: Componente concentra 4 blocos independentes:
//   1. Carregamento de listas/memberships/frecency (`useQuickAddData`)
//   2. Submissão de add/remove com confirmação e progresso (`useQuickAddSubmit`)
//   3. Filtro + ordenação por frecency (`sortAndFilterLists`)
//   4. Linha virtualizada da lista (`<QuickAddListRow />`)
// ============================================================================
export function QuickAddPanel({
  handle,
  onClose,
}: {
  handle: string;
  onClose: () => void;
}) {
  const [lists, setLists] = useState<List[]>([]);
  const [existing, setExisting] = useState<string[]>([]);
  const [selectionReady, setSelectionReady] = useState(false);
  const [usage, setUsage] = useState<UsageMap>({});
  const [rankClock, setRankClock] = useState(0);
  const [recent, setRecent] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("Carregando listas…");
  const busy = false;
  const [refreshing, setRefreshing] = useState(true);
  const [retry, setRetry] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const [completed, setCompleted] = useState<string[]>([]);
  const [progress, setProgress] = useState({ done: 0, total: 0 });

  const controller = useRef<AbortController | null>(null);
  const submitting = useRef(false);
  const identity = useRef("");
  const persisting = useRef(new Set<string>());
  const hydrationRevision = useRef(0);
  const [pending, setPending] = useState<MembershipIntent[]>([]);
  const revision = useRef(0);
  const session = useRef<MembershipSession<List> | null>(null);
  const owner = useRef("");

  // ==========================================================================
  // 🚨 AGENT: EXTRAIR `useQuickAddData` PARA `./use-quick-add-data.ts` 🚨
  // Motivo: Hidrata cache, consulta `profileListSlots`, carrega `recent-list`
  // e `readUsage` com controle de abort e sessão.
  // ==========================================================================
  useEffect(() => {
    const c = new AbortController();
    controller.current = c;
    const initialRevision = revision.current;

    const canApplyRefresh = () =>
      !c.signal.aborted &&
      account === accountId() &&
      revision.current === initialRevision &&
      !submitting.current;

    const account = accountId();
    owner.current = account;
    session.current = null;
    identity.current = "";
    persisting.current.clear();
    setPending([]);
    const membershipKey = "profile-memberships:" + handle.toLowerCase();

    setLists([]);
    setExisting([]);
    setLoadFailed(false);
    setSelectionReady(false);
    setCompleted([]);
    setRecent("");
    setUsage({});
    setRankClock(Date.now());
    setQuery("");
    setProgress({ done: 0, total: 0 });
    setRefreshing(true);
    setStatus("Carregando suas listas…");

    void (async () => {
      try {
        if (!account) throw Error("Sessão indisponível");

        const signal = AbortSignal.any([c.signal, AbortSignal.timeout(60000)]);

        const [
          cached,
          cachedMemberships,
          last,
          history,
          cachedIdentity,
          outbox,
        ] = await Promise.all([
          read<List[]>("confirmed-owned-lists", [], account).catch(() => []),
          read<List[] | null>(membershipKey, null, account).catch(() => null),
          read("recent-list", "", account).catch(() => ""),
          readUsage(account).catch(() => ({})),
          read<string>(
            "profile-identity:" + handle.toLowerCase(),
            "",
            account,
          ).catch(() => ""),
          readMembershipOutbox(account),
        ]);

        if (c.signal.aborted || account !== accountId()) return;

        identity.current = /^\d+$/.test(cachedIdentity) ? cachedIdentity : "";

        setPending(
          outbox
            .filter(
              (row) =>
                row.userId === identity.current &&
                row.handle.toLowerCase() === handle.toLowerCase(),
            )
            .map((row) => ({
              id: row.listId,
              account: row.account,
              handle: row.handle,
              selected: row.selected,
            })),
        );

        setLists(cached);
        setUsage(history);
        setRecent(cached.some((l) => l.id === last) ? last : "");

        if (Array.isArray(cachedMemberships)) {
          setExisting(cachedMemberships.map((list) => list.id));
          setSelectionReady(cached.length > 0 && Boolean(identity.current));
          setStatus("Dados locais · Atualizando suas listas…");
        }

        const {
          lists: own,
          memberships,
          userId,
        } = await profileListSlots(handle, signal);
        if (!own.length && cached.length)
          throw Error("Consulta retornou zero listas; cache preservado");
        if (!canApplyRefresh()) return;

        identity.current = userId;

        session.current = {
          account,
          handle,
          userId,
          lists: own,
          memberships,
          confirmedAt: Date.now(),
        };

        setExisting(memberships.map((list) => list.id));
        await Promise.allSettled([
          save("confirmed-owned-lists", own, account),
          save(membershipKey, memberships, account),
          save("profile-identity:" + handle.toLowerCase(), userId, account),
        ]);

        if (!canApplyRefresh()) return;

        setSelectionReady(true);
        setLists(own);
        setUsage(history);
        setRecent(own.some((l) => l.id === last) ? last : "");
        setStatus(own.length ? "" : "Nenhuma lista própria confirmada");
      } catch (error) {
        if (canApplyRefresh()) {
          setLoadFailed(true);
          setStatus(
            "Atualização indisponível · Últimos dados locais preservados: " +
              String(error),
          );
        }
      } finally {
        if (!c.signal.aborted) setRefreshing(false);
      }
    })();

    return () => c.abort();
  }, [handle, retry]);

  // ==========================================================================
  // 🚨 AGENT: EXTRAIR `submit` PARA `useQuickAddSubmit` (`./use-quick-add-submit.ts`) 🚨
  // Motivo: Fluxo crítico de mutação (revalida pertencimento, resolve userId,
  // executa add/remove em série, dispara `x3:membership-changed`, atualiza
  // frecency e progresso).
  // ==========================================================================
  useEffect(() => {
    const account = owner.current;
    const c = controller.current;

    if (!account || !c) return;

    const refresh = async () => {
      const generation = ++hydrationRevision.current;
      const userId = identity.current;

      if (!userId || c.signal.aborted || account !== accountId()) return;

      try {
        const rows = await readMembershipOutbox(account);

        const memberships = await read<List[] | null>(
          "profile-memberships:" + handle.toLowerCase(),
          null,
          account,
        );

        if (
          c.signal.aborted ||
          account !== accountId() ||
          generation !== hydrationRevision.current ||
          userId !== identity.current
        )
          return;

        if (memberships !== null) {
          setExisting(memberships.map((list) => list.id));
        }

        const next = rows
          .filter(
            (row) =>
              row.userId === userId &&
              row.handle.toLowerCase() === handle.toLowerCase(),
          )
          .map((row) => ({
            id: row.listId,
            account: row.account,
            handle: row.handle,
            selected: row.selected,
          }));

        setPending((old) => [
          ...next,
          ...old.filter(
            (row) =>
              persisting.current.has(row.id) &&
              !next.some((item) => item.id === row.id),
          ),
        ]);

        if (next.length) {
          setStatus("Operações persistidas · aguardando confirmação");
        }
      } catch (error) {
        if (!c.signal.aborted && account === accountId()) {
          setStatus("Fila local indisponível: " + String(error));
        }
      }
    };

    const wake = () => {
      void refresh();
    };

    document.addEventListener("x3:membership-changed", wake);
    document.addEventListener("x3:membership-outbox-changed", wake);
    window.addEventListener("online", wake);

    const timer = window.setInterval(wake, 3000);

    wake();

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("x3:membership-changed", wake);
      document.removeEventListener("x3:membership-outbox-changed", wake);
      window.removeEventListener("online", wake);
    };
  }, [handle, retry]);

  function queueSelection(id: string, selected: boolean) {
    const account = accountId();
    const c = controller.current;
    const userId = identity.current;

    if (
      !durableMembershipEnabled ||
      !selectionReady ||
      !account ||
      account !== owner.current ||
      !c ||
      c.signal.aborted ||
      !/^\d+$/.test(userId) ||
      !lists.some((list) => list.id === id) ||
      persisting.current.has(id) ||
      pending.some((row) => row.id === id)
    )
      return;

    const intent: MembershipIntent = {
      id,
      account,
      handle,
      selected,
    };

    const operation: MembershipOperation = {
      operationId: crypto.randomUUID(),
      account,
      handle,
      userId,
      listId: id,
      selected,
      createdAt: Date.now(),
      attempts: 0,
      nextAt: 0,
    };

    persisting.current.add(id);
    revision.current++;
    setPending((old) => [...old, intent]);

    void (async () => {
      try {
        await persistMembershipOperation(operation);

        if (!c.signal.aborted && account === accountId()) {
          setStatus("Operação salva na fila");
        }
      } catch (error) {
        if (!c.signal.aborted && account === accountId()) {
          setPending((old) => old.filter((row) => row !== intent));
          setStatus("Não foi possível salvar: " + String(error));
        }
      } finally {
        persisting.current.delete(id);

        document.dispatchEvent(new Event("x3:membership-outbox-changed"));
      }
    })();
  }

  const filtered = lists
    .filter(
      (l) =>
        l.name.toLowerCase().includes(query.trim().toLowerCase()) ||
        l.id.includes(query.trim()),
    )
    .sort((a, b) => {
      return (
        frecency(usage[b.id], rankClock) - frecency(usage[a.id], rankClock) ||
        (usage[b.id]?.lastUsed ?? 0) - (usage[a.id]?.lastUsed ?? 0) ||
        a.name.localeCompare(b.name, "pt-BR", {
          sensitivity: "base",
          numeric: true,
        }) ||
        a.id.localeCompare(b.id)
      );
    });

  const scrollRef = useRef<HTMLDivElement>(null);
  const virtual = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 72,
    overscan: 6,
    getItemKey: (i) => filtered[i].id,
  });
  const last = lists.find((l) => l.id === recent);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div>
          <small>Adicionar a listas</small>
          <h3>@{handle}</h3>
        </div>
        <button onClick={onClose} aria-label="Voltar">
          ×
        </button>
      </div>

      {last && !existing.includes(last.id) && !completed.includes(last.id) && (
        <button
          disabled={
            !selectionReady || pending.some((intent) => intent.id === last.id)
          }
          onClick={() => queueSelection(last.id, true)}
          className="flex flex-col gap-1 rounded-2xl border border-[#1d9bf0]/30 bg-[#1d9bf0]/10 p-4 text-left disabled:opacity-50"
        >
          <small>⚡ Última lista utilizada</small>
          <strong>{last.name}</strong>
          <small>Adicionar em um toque →</small>
        </button>
      )}

      <input
        type="search"
        aria-label="Buscar listas"
        placeholder="Buscar suas listas…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="w-full rounded-full border border-current/20 bg-transparent px-4 py-3"
      />

      <div className="flex items-center justify-between">
        <small>
          {filtered.length} listas · {existing.length} vinculadas
        </small>
        <small>
          {refreshing
            ? "Atualizando…"
            : busy
              ? "Confirmando…"
              : "Salvamento automático"}
        </small>
      </div>

      {pending.length > 0 && (
        <small role="status" aria-live="polite">
          {pending.length} operações pendentes
        </small>
      )}

      {status && (
        <small role="status" aria-live="polite">
          {status}
        </small>
      )}

      {progress.total > 0 && (
        <div role="status" className="flex flex-col gap-2">
          <div className="h-1.5 overflow-hidden rounded-full bg-current/10">
            {busy ? (
              <div className="h-full w-1/3 animate-pulse rounded-full bg-[#1d9bf0]" />
            ) : (
              <div
                className="h-full rounded-full bg-[#1d9bf0] w-[var(--x3-progress-width)]"
                style={
                  {
                    "--x3-progress-width":
                      (100 * progress.done) / progress.total + "%",
                  } as TailwindCSSProperties
                }
              />
            )}
          </div>
          <small>
            {progress.done}/{progress.total} confirmadas pelo X
          </small>
        </div>
      )}

      {/* =====================================================================
          🚨 AGENT: EXTRAIR `<QuickAddListRow />` PARA `./QuickAddListRow.tsx` 🚨
          Motivo: Card de cada item virtualizado (imagem/fallback + badge de
          frecency + checkbox) deixa o render principal limpo.
          ===================================================================== */}
      <div ref={scrollRef} className="max-h-[45vh] overflow-y-auto">
        <div
          className="relative h-[var(--x3-virtual-height)]"
          style={
            {
              "--x3-virtual-height": `${virtual.getTotalSize()}px`,
            } as VirtualCSSProperties
          }
        >
          {virtual.getVirtualItems().map((item) => {
            const l = filtered[item.index];
            const done = optimisticMembership(existing, pending, l.id);
            const queued = pending.some((intent) => intent.id === l.id);

            return (
              <label
                key={l.id}
                ref={virtual.measureElement}
                data-index={item.index}
                style={
                  {
                    "--x3-virtual-offset": `${item.start}px`,
                  } as VirtualCSSProperties
                }
                className="x3-row-card absolute top-0 left-0 w-full translate-y-[var(--x3-virtual-offset)]"
              >
                <span className="flex min-w-0 items-center gap-3">
                  {l.image ? (
                    <img
                      src={l.image}
                      alt=""
                      loading="lazy"
                      className="size-12 shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-current/10"
                    >
                      ☷
                    </span>
                  )}
                  <span>
                    <strong>{l.name}</strong>
                    {queued ? (
                      <small role="status">
                        {done ? "Inclusão pendente" : "Remoção pendente"}
                      </small>
                    ) : done ? (
                      <small>✓ Já está nesta lista</small>
                    ) : l.id === recent ? (
                      <small>Usada recentemente</small>
                    ) : (usage[l.id]?.count ?? 0) > 1 ? (
                      <small>Usada {usage[l.id].count} vezes</small>
                    ) : null}
                  </span>
                </span>

                <input
                  type="checkbox"
                  disabled={!selectionReady || queued}
                  aria-busy={queued}
                  checked={done}
                  onChange={(e) => queueSelection(l.id, e.target.checked)}
                />
              </label>
            );
          })}
        </div>
      </div>

      {loadFailed && !busy && !refreshing && !pending.length && (
        <button onClick={() => setRetry((n) => n + 1)}>Tentar novamente</button>
      )}
      {!busy && !refreshing && !loadFailed && !filtered.length && (
        <small>Nenhuma lista encontrada.</small>
      )}

      <small>
        Marque para adicionar. Desmarque para remover. Alterações confirmadas
        automaticamente.
      </small>
    </div>
  );
}
