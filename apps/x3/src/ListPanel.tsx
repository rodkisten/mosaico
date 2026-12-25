import { ActivitySummaryCard } from "../../../packages/shared-ui/src/activity/activity-summary-card";
import { matchesActivity } from "../../../packages/shared-ui/src/activity/activity-filter";
import { useActivityFilter } from "../../../packages/shared-ui/src/activity/use-activity-filter";
import { ActivityFilterControl } from "../../../packages/shared-ui/src/activity/activity-filter-control";
import { useUserActivity } from "./use-user-activity";
import { MemberActivity } from "./MemberActivity";
import { Switch } from "../components/ui/switch";
import { SmartListsPanel } from "./SmartListsPanel";
import { NativeLink } from "./NativeLink";
import { navigateShell, useShellRoute } from "./shell-router";
import { profileListsPath } from "./profile-resolver";
import { mergeMembers } from "./member-merge";
import { runListCopy, type CopyProgress } from "./list-copy";
import { ListCard, ListSkeleton } from "./ListCard";
import { TimelinePanel } from "./TimelinePanel";
import { debug } from "./debug";
import { ownedLists, fetchMembers, addMember, relayLists } from "./list-api";
import { useEffect, useState, useRef, type ReactNode } from "react";
import {
  accountId,
  discover,
  visibleMembers,
  mergeLists,
  read,
  save,
  type List,
  type Member,
} from "./list-cache";

// ============================================================================
// 🚨 AGENT: EXTRAIR `FeatureToggle` PARA `./FeatureToggle.tsx` 🚨
// Motivo: Componente genérico de UI não deveria morar dentro de `ListPanel.tsx`
// (viola `react/no-multi-comp`).
// ============================================================================
export function FeatureToggle({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="xthree:flex xthree:items-center xthree:justify-between xthree:gap-3 xthree:py-2">
      <span className="xthree:grid xthree:gap-1">
        {title}
        <small className="xthree:text-muted-foreground">{description}</small>
      </span>
      <Switch aria-label={title} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

// ============================================================================
// 🚨 AGENT: EXTRAIR `NativeAction` PARA `./NativeAction.tsx` 🚨
// Motivo: Wrapper simples de `NativeLink` exportado no mesmo arquivo de
// `ListPanel` (viola `react/no-multi-comp`).
// ============================================================================
export function NativeAction({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <NativeLink className="native-action" href={href}>
      {children}
    </NativeLink>
  );
}

// ============================================================================
// 🚨 AGENT: REFATORAÇÃO CRÍTICA — QUEBRAR `ListPanel` 🚨
// Motivo: Componente com ~450+ linhas acumulando:
//   1. Persistência de destino padrão (`useListTarget`)
//   2. Catálogo + sync manual + autoSync + DOM observation (`useListSync`)
//   3. Seleção persistida por conta/lista (`useMemberSelection`)
//   4. Cópia em lote com progresso/cancelamento (`useListCopy`)
//   5. Tela de detalhe da lista (`<ListDetailView />`)
//   6. Tela de catálogo de listas (`<ListCatalogView />`)
// ============================================================================
export function ListPanel({
  capture,
  timeline,
  copyEnabled,
  autoSync,
}: {
  capture: boolean;
  timeline: boolean;
  copyEnabled: boolean;
  autoSync: boolean;
}) {
  const [query, setQuery] = useState("");
  const [listQuery, setListQuery] = useState("");
  const [loaded, setLoaded] = useState<string[]>([]);
  const lock = useRef(false);
  const cancelCopy = useRef(false);
  const [copying, setCopying] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  const [reviewCopy, setReviewCopy] = useState("");
  const [copyProgress, setCopyProgress] = useState({
    total: 0,
    done: 0,
    skipped: 0,
  });
  const [lists, setLists] = useState<List[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [verified, setVerified] = useState<List[]>([]);
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState("");
  const [targetAccount, setTargetAccount] = useState("");
  const owner = accountId();

  // ==========================================================================
  // 🚨 AGENT: EXTRAIR `useDefaultListTarget` PARA `./use-default-list-target.ts` 🚨
  // Motivo: Carrega e salva `default-list-target` e `confirmed-owned-lists`
  // isoladamente por conta.
  // ==========================================================================
  useEffect(() => {
    let active = true;
    setTarget("");
    setTargetAccount("");
    setVerified([]);
    if (!owner) return;
    void Promise.all([
      read("default-list-target", "", owner),
      read<List[]>("confirmed-owned-lists", [], owner),
    ])
      .then(([saved, cached]) => {
        if (!active || owner !== accountId()) return;
        setTarget(/^\d+$/.test(saved) ? saved : "");
        setVerified(
          cached.filter((l) => l.ownerId === owner && l.ownership === "owned"),
        );
        setTargetAccount(owner);
      })
      .catch((cause) => {
        if (active) setError(String(cause));
      });
    return () => {
      active = false;
    };
  }, [owner]);

  function chooseTarget(id: string) {
    if (!owner || targetAccount !== owner || owner !== accountId()) return;
    setTarget(id);
    void save("default-list-target", id, owner).catch((cause) =>
      setError(String(cause)),
    );
  }

  // ==========================================================================
  // 🚨 AGENT: EXTRAIR `refreshCatalog` E `refresh` PARA `./list-sync.ts` 🚨
  // Motivo: Lógica de API + cache + lock não precisa estar acoplada ao render.
  // ==========================================================================
  async function refreshCatalog(account: string, signal: AbortSignal) {
    const own = await ownedLists(signal);
    if (account !== accountId()) throw Error("Conta alterada");
    await save("confirmed-owned-lists", own, account);
    setVerified(own);
    const cached = await read<List[]>("lists", [], account);
    setLists(mergeLists(cached, own));
    const discovered = await relayLists(signal).catch((cause) => {
      debug("lists", "warning", "followed catalog", String(cause));
      return [];
    });
    if (account !== accountId()) throw Error("Conta alterada");
    const merged = mergeLists(mergeLists(cached, discovered), own);
    await save("lists", merged, account);
    setLists(merged);
  }

  const [chosen, setChosen] = useState<string[]>([]);
  const [draftScope, setDraftScope] = useState("");

  async function refresh(id?: string) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const signal = AbortSignal.timeout(60000);
      const account = accountId();
      if (!account) throw Error("Sessão indisponível");

      const syncKey = "sync:" + (id ?? "lists");
      await save(syncKey + ":attempt", Date.now(), account);

      if (!id) await refreshCatalog(account, signal);
      if (id) {
        const fetched = await fetchMembers(id, signal);
        if (account !== accountId()) throw Error("Conta alterada");
        const old = await read<Member[]>("members", [], account);
        const next = [...old.filter((m) => m.listId !== id), ...fetched];
        await save("members", next, account);
        if (account !== accountId()) throw Error("Conta alterada");
        setMembers(next);
        setLoaded((old) => [...new Set([...old, "members:" + id])]);
      }
      signal.throwIfAborted();
      if (account !== accountId()) throw Error("Conta alterada");
      await save(syncKey + ":success", Date.now(), account);
    } catch (e) {
      debug("lists", "error", "sync/copy", String(e));
      setError(String(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  // ==========================================================================
  // 🚨 AGENT: EXTRAIR `copy` + ESTADOS DE PROGRESSO PARA `useListCopy` 🚨
  // Motivo: Gerencia `copying`, `copyStatus`, `reviewCopy`, `copyProgress`,
  // `cancelCopy` e checkpoint de seleção — é um fluxo inteiro independente.
  // ==========================================================================
  async function copy() {
    if (
      lock.current ||
      !target ||
      targetAccount !== accountId() ||
      !chosen.length ||
      draftScope !== scope ||
      target === selected ||
      !verified.some((l) => l.id === target)
    )
      return;

    const account = accountId();
    if (!account) return;

    const destination = target;

    if (reviewCopy !== copyReviewKey) return;
    setReviewCopy("");

    lock.current = true;
    cancelCopy.current = false;
    setBusy(true);
    setCopying(true);
    setError("");
    setCopyStatus("Confirmando destino…");

    let progress: CopyProgress = { total: chosen.length, done: 0, skipped: 0 };
    const guard = () => {
      if (account !== accountId()) throw Error("Conta alterada");
    };

    try {
      const result = await runListCopy({
        sourceId: selected,
        targetId: destination,
        chosen,
        sourceMembers: members
          .filter((m) => m.listId === selected)
          .map((m) => m.userId),
        guard,
        cancelled: () => cancelCopy.current,
        loadOwned: async () =>
          (await ownedLists(AbortSignal.timeout(120000))).map((l) => l.id),
        loadExisting: async () =>
          (await fetchMembers(destination, AbortSignal.timeout(120000))).map(
            (m) => m.userId,
          ),
        add: (id) =>
          addMember(destination, id, AbortSignal.timeout(60000), guard),
        checkpoint: async (remaining) => {
          await save(draftKey, remaining, account);
          guard();
          setChosen(remaining);
        },
        report: (next) => {
          progress = next;
          setCopyProgress(next);
        },
        phase: setCopyStatus,
      });

      guard();
      if (result.done) await save("recent-list", destination, account);
      setCopyStatus(
        (result.cancelled ? "Cancelada. " : "Concluída. ") +
          result.done +
          " inclusões confirmadas · " +
          result.skipped +
          " já presentes",
      );
    } catch (error) {
      debug("lists", "error", "copy", String(error));

      setError(
        progress.done +
          " inclusões confirmadas · " +
          progress.skipped +
          " já presentes. " +
          String(error) +
          (progress.attempted
            ? " A próxima tentativa vai reconfirmar os membros do destino antes de repetir."
            : "") +
          " A seleção restante foi preservada.",
      );

      setCopyStatus("Cópia pausada · revise e retome");
    } finally {
      // Invalidate destination freshness after any attempted mutation.
      if (progress.done || progress.attempted) {
        setLoaded((old) =>
          old.filter((key) => key !== "members:" + destination),
        );
      }

      lock.current = false;
      setBusy(false);
      setCopying(false);
    }
  }

  const { listId: selected } = useShellRoute();
  const setSelected = (listId: string) =>
    navigateShell({ tab: "lists", listId });
  const [error, setError] = useState("");
  const draftAccount = accountId();
  const draftKey = "member-selection:" + selected;
  const scope = draftAccount + ":" + draftKey;

  // ==========================================================================
  // 🚨 AGENT: EXTRAIR `useMemberSelection` PARA `./use-member-selection.ts` 🚨
  // Motivo: Dois `useEffect` dedicados apenas a hidratar e persistir `chosen`
  // por `scope` (conta + lista).
  // ==========================================================================
  useEffect(() => {
    let active = true;
    setDraftScope("");
    setChosen([]);
    if (draftAccount && selected) {
      void read<string[]>(draftKey, [], draftAccount)
        .then((ids) => {
          if (!active || draftAccount !== accountId()) return;
          setChosen(ids.filter((id) => /^\d+$/.test(id)));
          setDraftScope(scope);
        })
        .catch((error) => {
          if (active) setError(String(error));
        });
    }
    return () => {
      active = false;
    };
  }, [scope, draftAccount, draftKey, selected]);

  useEffect(() => {
    if (
      copying ||
      !selected ||
      draftScope !== scope ||
      draftAccount !== accountId()
    )
      return;
    void save(draftKey, chosen, draftAccount).catch((error) =>
      setError(String(error)),
    );
  }, [chosen, copying, draftScope, scope, draftAccount, draftKey, selected]);

  // ==========================================================================
  // 🚨 AGENT: EXTRAIR `useListAutoSync` PARA `./use-list-auto-sync.ts` 🚨
  // Motivo: Polling a cada 15s acoplado ao `ListPanel` + `AbortController`.
  // ==========================================================================
  useEffect(() => {
    if (!capture || !autoSync) return;
    let active = true;
    const c = new AbortController();
    const account = accountId();
    async function run() {
      if (
        !active ||
        lock.current ||
        document.hidden ||
        !account ||
        account !== accountId()
      )
        return;
      const route = location.pathname;
      const id = route.match(/\/lists\/(\d+)(?:\/members)?\/?$/)?.[1];
      if (!id && !/\/lists\/?$/.test(route)) return;
      lock.current = true;
      try {
        const key = "sync:" + (id ?? "lists");
        const attemptKey = key + ":attempt";
        const legacy = await read(key, 0, account);
        const last = await read(attemptKey, legacy, account);
        if (Date.now() - last < 300000) return;
        await save(attemptKey, Date.now(), account);

        const signal = AbortSignal.any([c.signal, AbortSignal.timeout(60000)]);
        if (!id) {
          await refreshCatalog(account, signal);
        }
        if (id) {
          const fetched = await fetchMembers(id, signal);
          const old = await read<Member[]>("members", [], account);
          signal.throwIfAborted();
          const next = [...old.filter((m) => m.listId !== id), ...fetched];
          await save("members", next, account);
          if (active && account === accountId()) {
            setMembers(next);
            setLoaded((previous) => [
              ...new Set([...previous, "members:" + id]),
            ]);
          }
        }
        signal.throwIfAborted();
        if (account !== accountId()) throw Error("Conta alterada");
        await save(key + ":success", Date.now(), account);
      } catch (e) {
        debug("lists", "error", "sync/copy", String(e));
        if (active) setError(String(e));
      } finally {
        lock.current = false;
      }
    }
    void run();
    const timer = setInterval(() => void run(), 15000);
    return () => {
      active = false;
      c.abort();
      clearInterval(timer);
    };
  }, [capture, autoSync]);

  // ==========================================================================
  // 🚨 AGENT: EXTRAIR `useListDomObserver` PARA `./use-list-dom-observer.ts` 🚨
  // Motivo: Polling a cada 1.5s para ler DOM (`discover`/`visibleMembers`) e
  // mesclar com cache local.
  // ==========================================================================
  useEffect(() => {
    let active = true;
    let busy = false;
    const account = accountId();
    async function sync() {
      if (
        lock.current ||
        busy ||
        !active ||
        !account ||
        accountId() !== account
      )
        return;
      busy = true;
      lock.current = true;
      try {
        const cached = await read<List[]>("lists", [], account);
        const next = mergeLists(cached, discover());
        const old = await read<Member[]>("members", [], account);
        const visible = capture
          ? visibleMembers().filter((m) => next.some((l) => l.id === m.listId))
          : [];
        // A completed GraphQL snapshot is authoritative. DOM observations must
        // never reintroduce stale or unverified identities into that list.
        const observedIds = [...new Set(visible.map((m) => m.listId))];
        const confirmed = new Set(
          (
            await Promise.all(
              observedIds.map(async (id) =>
                (await read("sync:" + id + ":success", 0, account)) > 0
                  ? id
                  : null,
              ),
            )
          ).filter((id): id is string => id !== null),
        );
        const all = mergeMembers(
          old,
          visible.filter((m) => !confirmed.has(m.listId)),
        );
        if (!active || accountId() !== account) return;
        if (JSON.stringify(next) !== JSON.stringify(cached))
          await save("lists", next, account);
        if (JSON.stringify(all) !== JSON.stringify(old))
          await save("members", all, account);
        if (active) {
          setLists(next);
          setMembers(all);
        }
      } catch (e) {
        debug("lists", "error", "sync/copy", String(e));
        if (active) setError(String(e));
      } finally {
        busy = false;
        lock.current = false;
      }
    }
    void sync();
    const timer = setInterval(() => void sync(), 1500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [capture]);

  const people = members.filter(
    (m) =>
      /^[a-zA-Z0-9_]{1,15}$/.test(m.handle) &&
      (!m.userId || /^\d+$/.test(m.userId)),
  );
  const ownLists = targetAccount === owner ? verified : [];
  const groups = [
    {
      key: "owned",
      title: "Criadas por mim",
      items: ownLists,
    },
  ];
  const current =
    ownLists.find((l) => l.id === selected) ??
    lists.find((l) => l.id === selected);
  const candidates = people.filter(
    (m) =>
      m.listId === selected &&
      (m.name + " @" + m.handle).toLowerCase().includes(query.toLowerCase()),
  );
  const activity = useUserActivity(
    owner,
    candidates.map((member) => member.userId),
    Boolean(selected),
  );
  const activityFilter = useActivityFilter(owner, "x3");
  const filtered = candidates.filter((member) =>
    matchesActivity(
      activityFilter.filter,
      member.userId ? activity.data?.[member.userId]?.counts : undefined,
    ),
  );

  const ids = filtered.flatMap((m) => (m.userId ? [m.userId] : []));
  const copyReviewKey = JSON.stringify([scope, target, chosen]);
  const reviewingCopy = reviewCopy === copyReviewKey;
  const targetName = ownLists.find((l) => l.id === target)?.name;

  return (
    <div className="x3-panel">
      {current ? (
        <>
          {/* =================================================================
              🚨 AGENT: EXTRAIR `<ListDetailView />` PARA `./ListDetailView.tsx` 🚨
              Motivo: Toda a tela de detalhe da lista, filtro de membros,
              `<CopyProgressCard />` e `<CopyReviewBar />` estão inline aqui.
              ================================================================= */}
          <button
            className="self-start rounded-full px-3 py-2"
            disabled={busy}
            onClick={() => {
              setSelected("");
              setError("");
            }}
          >
            ← Todas as listas
          </button>
          <h3>{current.name || "Lista " + current.id}</h3>

          <small>
            {people.filter((m) => m.listId === selected).length} {"membros"} ·{" "}
            {loaded.includes("members:" + selected)
              ? "Sincronizada nesta sessão"
              : "Cache local"}
          </small>
          <div className="x3-actions">
            <button
              className="native-action x3-button-primary"
              disabled={busy}
              onClick={() => void refresh(selected)}
            >
              {busy ? "Carregando" : "Buscar membros"}
            </button>

            <NativeAction href={"/i/lists/" + selected + "/members"}>
              Abrir no X
            </NativeAction>
          </div>
          {timeline && <TimelinePanel key={selected} id={selected} />}
          <input
            className="x3-input"
            placeholder="Buscar nome ou @usuário"
            aria-label={"Buscar membros"}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <ActivityFilterControl
            value={activityFilter.filter}
            onChange={activityFilter.setFilter}
            total={candidates.length}
            visible={filtered.length}
            density="compact"
            disabled={!owner}
          />
          <ActivitySummaryCard
            authors={candidates.map((member) => member.userId)}
            snapshots={activity.data}
            loading={activity.isFetching}
            failed={activity.isError}
            density="compact"
          />

          {copyEnabled && (
            <div className="x3-actions">
              <button
                disabled={busy || draftScope !== scope}
                onClick={() => setChosen([...new Set([...chosen, ...ids])])}
              >
                Selecionar visíveis
              </button>
              <button disabled={busy} onClick={() => setChosen([])}>
                Limpar seleção
              </button>
              <small>{chosen.length} selecionados</small>
            </div>
          )}
          {error && (
            <div role="alert" className="x3-warning">
              {error}
            </div>
          )}
          {!filtered.length && (
            <small>
              {busy
                ? "Consultando GraphQL…"
                : "Nenhum resultado. Sincronize ou abra a lista no X."}
            </small>
          )}
          {copyProgress.total > 0 && (
            <div className="x3-card">
              <div className="flex items-center justify-between">
                <strong>Copiar usuários</strong>
                <small>
                  {copyProgress.done + copyProgress.skipped}/
                  {copyProgress.total}
                </small>
              </div>
              <progress
                className="my-3 w-full accent-[#1d9bf0]"
                max={copyProgress.total}
                value={copyProgress.done + copyProgress.skipped}
                aria-label="Progresso da cópia"
              />
              <small role="status" aria-live="polite">
                {copyStatus}
              </small>
              <small>
                {copyProgress.done} adicionados · {copyProgress.skipped} já
                presentes
              </small>
              {copying && (
                <button
                  className="mt-3 native-action"
                  onClick={() => {
                    cancelCopy.current = true;
                    setCopyStatus("Cancelando após a operação atual…");
                  }}
                >
                  Cancelar
                </button>
              )}
            </div>
          )}
          {copyEnabled && chosen.length > 0 && (
            <div className="x3-actions">
              <select
                aria-label="Lista de destino"
                disabled={busy}
                value={
                  target !== selected && ownLists.some((l) => l.id === target)
                    ? target
                    : ""
                }
                onChange={(e) => chooseTarget(e.target.value)}
              >
                <option value="">Escolher destino</option>
                {ownLists
                  .filter((l) => l.id !== selected)
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
              </select>
              <button
                className="native-action x3-button-primary"
                disabled={
                  busy ||
                  target === selected ||
                  !ownLists.some((l) => l.id === target)
                }
                onClick={() => {
                  if (reviewingCopy) void copy();
                  else setReviewCopy(copyReviewKey);
                }}
              >
                {reviewingCopy
                  ? "Confirmar cópia"
                  : `Revisar cópia de ${chosen.length}`}
              </button>
              {reviewingCopy && (
                <div role="status" className="x3-notice">
                  <strong>
                    {chosen.length} selecionados → {targetName}
                  </strong>
                  <small>
                    Quem já estiver no destino será ignorado. Nenhum membro será
                    removido.
                  </small>
                  <button type="button" onClick={() => setReviewCopy("")}>
                    Voltar
                  </button>
                </div>
              )}
              {!verified.length && (
                <button disabled={busy} onClick={() => void refresh()}>
                  Confirmar listas de destino
                </button>
              )}
            </div>
          )}
          {filtered.map((m) => (
            <div
              className="flex min-w-0 items-start gap-2 rounded-xl border border-current/10 p-3 transition-colors hover:bg-current/5"
              key={m.handle}
            >
              {copyEnabled && m.userId && (
                <input
                  type="checkbox"
                  aria-label={"Selecionar " + m.handle}
                  disabled={busy}
                  checked={chosen.includes(m.userId)}
                  onChange={(e) => {
                    const id = m.userId!;
                    setChosen((old) =>
                      e.target.checked
                        ? [...new Set([...old, id])]
                        : old.filter((x) => x !== id),
                    );
                  }}
                />
              )}
              {m.avatar?.startsWith("https://pbs.twimg.com/") && (
                <img
                  className="size-10 rounded-full"
                  src={m.avatar}
                  alt=""
                  loading="lazy"
                />
              )}
              <div className="grid min-w-0 flex-1 gap-2">
                <NativeLink href={"/" + m.handle}>
                  <strong>{m.name}</strong>
                  <small>@{m.handle}</small>
                </NativeLink>
                <MemberActivity
                  author={m.userId}
                  snapshot={m.userId ? activity.data?.[m.userId] : undefined}
                  loading={activity.isFetching}
                  failed={activity.isError}
                />
              </div>
            </div>
          ))}
        </>
      ) : (
        <>
          {/* =================================================================
              🚨 AGENT: EXTRAIR `<ListCatalogView />` PARA `./ListCatalogView.tsx` 🚨
              Motivo: Toda a tela de catálogo (header, seletor de destino padrão,
              busca e skeletons) está inline no mesmo ternário.
              ================================================================= */}
          <h3 className="text-xl font-bold tracking-tight">
            Minhas listas <small>{ownLists.length} listas próprias</small>
          </h3>
          <div className="x3-actions">
            <button
              className="native-action x3-button-primary"
              disabled={busy}
              onClick={() => void refresh()}
            >
              {busy ? "Sincronizando…" : "Sincronizar listas"}
            </button>
            {profileListsPath() !== "/i/lists" && (
              <NativeAction href={profileListsPath()}>
                Abrir listas no X
              </NativeAction>
            )}
          </div>
          <div className="grid gap-2">
            <label className="grid gap-1">
              Destino padrão
              <select
                aria-label="Destino padrão"
                value={ownLists.some((l) => l.id === target) ? target : ""}
                onChange={(e) => chooseTarget(e.target.value)}
                disabled={busy || targetAccount !== owner || !ownLists.length}
              >
                <option value="">Escolher destino</option>
                {ownLists.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </label>
            {!ownLists.length && !busy && (
              <small>Sincronize para confirmar suas listas próprias.</small>
            )}
          </div>
          <SmartListsPanel
            lists={mergeLists(lists, ownLists)}
            destinations={ownLists}
            defaultTarget={target}
          />
          <input
            className="x3-input"
            aria-label="Buscar listas"
            placeholder="Buscar lista…"
            value={listQuery}
            onChange={(e) => setListQuery(e.target.value)}
          />
          {error && (
            <div role="alert" className="x3-warning">
              {error}
            </div>
          )}
          {busy && !ownLists.length && (
            <div
              role="status"
              aria-label="Carregando listas"
              className="flex flex-col gap-2"
            >
              {[0, 1, 2].map((i) => (
                <ListSkeleton key={i} />
              ))}
            </div>
          )}
          {!busy &&
            ownLists.length > 0 &&
            !ownLists.some((l) =>
              l.name.toLowerCase().includes(listQuery.trim().toLowerCase()),
            ) && (
              <p role="status">Nenhuma lista própria corresponde à busca.</p>
            )}
          {groups.map((group) => {
            const items = group.items.filter((l) =>
              l.name.toLowerCase().includes(listQuery.trim().toLowerCase()),
            );
            if (!items.length) return null;

            return (
              <div key={group.key} className="flex flex-col gap-2">
                <div className="flex items-center justify-between py-2">
                  <strong>{group.title}</strong>
                  <small>{items.length}</small>
                </div>
                {items.map((l) => (
                  <ListCard
                    key={l.id}
                    list={l}
                    members={members.filter((m) => m.listId === l.id)}
                    verified={verified.some((v) => v.id === l.id)}
                    synced={loaded.includes("members:" + l.id)}
                    disabled={busy}
                    onOpen={() => {
                      setSelected(l.id);

                      setQuery("");
                      setError("");
                      setCopyStatus("");
                      setCopyProgress({ total: 0, done: 0, skipped: 0 });
                      if (capture && !loaded.includes("members:" + l.id))
                        void refresh(l.id);
                    }}
                  />
                ))}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
