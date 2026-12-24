import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useState, useRef } from "react";
import { accountId, read, save, type List } from "./list-cache";
import { frecency } from "./frecency";
import {
  reconcileMembership,
  usableMembershipSession,
  type MembershipSession,
} from "./membership-session";
import {
  belongsToSession,
  enqueueMembershipIntent,
  optimisticMembership,
  settleMembershipIntent,
  type MembershipIntent,
} from "./membership-intents";
import { rememberMembership } from "./profile-lists";
import { confirmListUsage, readUsage, type UsageMap } from "./frecency-store";
import { addMember, removeMember, profileListSlots } from "./list-api";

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
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(true);
  const [retry, setRetry] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const [completed, setCompleted] = useState<string[]>([]);
  const [progress, setProgress] = useState({ done: 0, total: 0 });

  const controller = useRef<AbortController | null>(null);
  const submitting = useRef(false);
  const processingIntent = useRef<MembershipIntent | null>(null);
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

        const [cached, cachedMemberships, last, history] = await Promise.all([
          read<List[]>("confirmed-owned-lists", [], account).catch(() => []),
          read<List[] | null>(membershipKey, null, account).catch(() => null),
          read("recent-list", "", account).catch(() => ""),
          readUsage(account).catch(() => ({})),
        ]);

        if (c.signal.aborted || account !== accountId()) return;

        setLists(cached);
        setUsage(history);
        setRecent(cached.some((l) => l.id === last) ? last : "");

        if (Array.isArray(cachedMemberships)) {
          setExisting(cachedMemberships.map((list) => list.id));
          setSelectionReady(cached.length > 0);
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
  async function submit(destinations: string[], removing = false) {
    if (busy || !selectionReady || submitting.current || !destinations.length)
      return;

    const account = accountId();
    const c = controller.current;

    if (!account || account !== owner.current || !c || c.signal.aborted) {
      setStatus("Conta alterada. Reabra o painel.");
      return;
    }

    const targets = [...new Set(destinations)].filter((id) =>
      removing
        ? existing.includes(id)
        : !existing.includes(id) && !completed.includes(id),
    );

    if (!targets.length) return;

    submitting.current = true;
    revision.current++;
    setBusy(true);
    setProgress({ done: 0, total: targets.length });

    let done = 0;

    try {
      const signal = AbortSignal.any([c.signal, AbortSignal.timeout(60000)]);

      setStatus("Verificando destinos…");

      let confirmed = session.current;

      if (!usableMembershipSession(confirmed, account, handle)) {
        const slots = await profileListSlots(handle, signal);

        signal.throwIfAborted();

        if (account !== accountId()) throw Error("Conta alterada");

        confirmed = {
          ...slots,
          account,
          handle,
          confirmedAt: Date.now(),
        };

        session.current = confirmed;
      }

      const { lists: own, memberships, userId: user } = confirmed;
      signal.throwIfAborted();
      if (account !== accountId()) throw Error("Conta alterada");

      const current = new Set(memberships.map((list) => list.id));

      setLists(own);
      setExisting([...current]);
      setCompleted([]);
      setLoadFailed(false);
      const membershipKey = "profile-memberships:" + handle.toLowerCase();
      let confirmedMemberships = [...memberships];
      const required = targets.filter((id) =>
        removing ? current.has(id) : !current.has(id),
      );

      if (targets.some((id) => !own.some((l) => l.id === id)))
        throw Error("Destino não confirmado");

      if (!required.length) {
        await save(membershipKey, memberships, account).catch(() => {});

        document.dispatchEvent(new Event("x3:membership-changed"));

        setProgress({
          done: targets.length,
          total: targets.length,
        });

        setStatus("Pertencimento já confirmado");
        return;
      }

      setProgress({
        done: 0,
        total: required.length,
      });

      for (const id of required) {
        signal.throwIfAborted();
        if (account !== accountId()) throw Error("Conta alterada");

        setStatus(
          (removing ? "Removendo" : "Adicionando") +
            " · aguardando fila e confirmação do X · " +
            (done + 1) +
            "/" +
            required.length,
        );

        if (removing) await removeMember(id, user, signal);
        else await addMember(id, user, signal);
        done++;

        if (account !== accountId()) break;

        const destination = own.find((list) => list.id === id);

        if (!destination) throw Error("Destino não confirmado");

        confirmedMemberships = reconcileMembership(
          confirmedMemberships,
          destination,
          !removing,
        );

        if (session.current === confirmed) {
          confirmed.memberships = confirmedMemberships;
        }

        await save(membershipKey, confirmedMemberships, account).catch(
          () => {},
        );

        document.dispatchEvent(new Event("x3:membership-changed"));

        if (c.signal.aborted || account !== accountId()) break;
        setExisting((old) =>
          removing
            ? old.filter((value) => value !== id)
            : [...new Set([...old, id])],
        );

        if (c.signal.aborted || account !== accountId())
          throw Error("Sessão alterada após inclusão");

        setCompleted((old) =>
          removing
            ? old.filter((value) => value !== id)
            : [...new Set([...old, id])],
        );
        setProgress({ done, total: required.length });

        if (!removing) {
          await Promise.allSettled([
            confirmListUsage(id, account),
            rememberMembership(account, handle, user, id),
          ]);
          if (!c.signal.aborted && account === accountId()) setRecent(id);
        }
      }

      setStatus(
        done + (removing ? " remoções confirmadas" : " inclusões confirmadas"),
      );
    } catch (error) {
      session.current = null;

      if (!c.signal.aborted && account === accountId())
        setStatus(done + " operações confirmadas. " + String(error));
    } finally {
      submitting.current = false;
      if (!c.signal.aborted) setBusy(false);
    }
  }

  // ==========================================================================
  // 🚨 AGENT: EXTRAIR `filtered` (ORDENAÇÃO POR FRECENCY) PARA `./frecency.ts` 🚨
  // Motivo: Função pura que pode ser testada unitariamente e memorizada.
  // ==========================================================================
  useEffect(() => {
    const invalidate = () => {
      session.current = null;
    };

    const invalidateExternal = () => {
      if (!submitting.current) invalidate();
    };

    window.addEventListener("x3:add-to-list", invalidateExternal);

    window.addEventListener("x3:remove-from-list", invalidateExternal);

    window.addEventListener("storage", invalidate);
    window.addEventListener("offline", invalidate);

    return () => {
      window.removeEventListener("x3:add-to-list", invalidateExternal);

      window.removeEventListener("x3:remove-from-list", invalidateExternal);

      window.removeEventListener("storage", invalidate);
      window.removeEventListener("offline", invalidate);
    };
  }, []);

  function queueSelection(id: string, selected: boolean) {
    const account = accountId();

    if (
      !selectionReady ||
      !account ||
      account !== owner.current ||
      !controller.current ||
      controller.current.signal.aborted ||
      !lists.some((list) => list.id === id)
    ) {
      return;
    }

    setPending((old) =>
      enqueueMembershipIntent(old, {
        id,
        account,
        handle,
        selected,
      }),
    );
  }

  useEffect(() => {
    if (
      busy ||
      !selectionReady ||
      submitting.current ||
      processingIntent.current ||
      !pending.length
    ) {
      return;
    }

    const intent = pending[0];

    if (!belongsToSession(intent, accountId(), handle)) {
      setPending((old) => settleMembershipIntent(old, intent));
      return;
    }

    processingIntent.current = intent;

    void submit([intent.id], !intent.selected).finally(() => {
      processingIntent.current = null;
      setPending((old) => settleMembershipIntent(old, intent));
    });
  }, [pending, busy, selectionReady, handle, existing, completed]);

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
                className="h-full rounded-full bg-[#1d9bf0]"
                style={{ width: (100 * progress.done) / progress.total + "%" }}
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
        <div style={{ height: virtual.getTotalSize(), position: "relative" }}>
          {virtual.getVirtualItems().map((item) => {
            const l = filtered[item.index];
            const done = optimisticMembership(existing, pending, l.id);
            const queued = pending.some((intent) => intent.id === l.id);

            return (
              <label
                key={l.id}
                ref={virtual.measureElement}
                data-index={item.index}
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  width: "100%",
                  transform: `translateY(${item.start}px)`,
                }}
                className="x3-row-card"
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
