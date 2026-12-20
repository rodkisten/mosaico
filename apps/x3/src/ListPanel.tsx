import { SmartListsPanel } from "./SmartListsPanel";
import { NativeLink } from "./NativeLink";
import { navigateShell, useShellRoute } from "./shell-router";
import { profileListsPath } from "./profile-resolver";
import { mergeMembers } from "./member-merge";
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
    <label className="x3-setting">
      <span>
        {title}
        <small>{description}</small>
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-label={title}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}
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
    const source = members;
    const allowed = new Set(
      source.filter((m) => m.listId === selected).map((m) => m.userId),
    );

    const queue = [...new Set(chosen)].filter(
      (id) => allowed.has(id) && /^[0-9]+$/.test(id),
    );

    if (!queue.length) return;

    if (reviewCopy !== copyReviewKey) return;
    setReviewCopy("");

    lock.current = true;
    cancelCopy.current = false;
    setBusy(true);
    setCopying(true);
    setError("");
    setCopyStatus("Confirmando destino…");
    setCopyProgress({ total: queue.length, done: 0, skipped: 0 });

    let done = 0;
    let skipped = 0;
    let attempted: string | undefined;

    try {
      const own = await ownedLists(AbortSignal.timeout(120000));

      if (!own.some((l) => l.id === destination))
        throw Error("Destino não confirmado");

      if (account !== accountId()) throw Error("Conta alterada");

      setCopyStatus("Verificando membros existentes…");

      const existing = await fetchMembers(
        destination,
        AbortSignal.timeout(120000),
      );
      let remaining = [...chosen];
      const present = new Set(existing.map((m) => m.userId));

      for (const id of queue) {
        if (cancelCopy.current) break;

        if (account !== accountId()) throw Error("Conta alterada");

        if (present.has(id)) {
          skipped++;
        } else {
          setCopyStatus(
            "Copiando " + (done + skipped + 1) + "/" + queue.length,
          );
          attempted = id;

          await addMember(destination, id, AbortSignal.timeout(60000));

          attempted = undefined;
          present.add(id);
          done++;
        }

        remaining = remaining.filter((value) => value !== id);
        await save(draftKey, remaining, account);
        if (account !== accountId()) throw Error("Conta alterada");
        setChosen(remaining);
        setCopyProgress({ total: queue.length, done, skipped });
      }

      if (account !== accountId()) throw Error("Conta alterada");

      if (done) await save("recent-list", destination, account);

      setCopyStatus(
        (cancelCopy.current ? "Cancelada. " : "Concluída. ") +
          done +
          " inclusões confirmadas · " +
          skipped +
          " já presentes",
      );
    } catch (error) {
      debug("lists", "error", "copy", String(error));

      setError(
        done +
          " inclusões confirmadas · " +
          skipped +
          " já presentes. " +
          String(error) +
          (attempted
            ? " A próxima tentativa vai reconfirmar os membros do destino antes de repetir."
            : "") +
          " A seleção restante foi preservada.",
      );

      setCopyStatus("Cópia pausada · revise e retome");
    } finally {
      // Invalidate destination freshness after any attempted mutation.
      if (done || attempted) {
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
    if (!selected || draftScope !== scope || draftAccount !== accountId())
      return;
    void save(draftKey, chosen, draftAccount).catch((error) =>
      setError(String(error)),
    );
  }, [chosen, draftScope, scope, draftAccount, draftKey, selected]);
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
  const filtered = people.filter(
    (m) =>
      m.listId === selected &&
      (m.name + " @" + m.handle).toLowerCase().includes(query.toLowerCase()),
  );
  const ids = filtered.flatMap((m) => (m.userId ? [m.userId] : []));
  const copyReviewKey = JSON.stringify([scope, target, chosen]);
  const reviewingCopy = reviewCopy === copyReviewKey;
  const targetName = ownLists.find((l) => l.id === target)?.name;
  return (
    <div className="xthree:flex xthree:flex-col xthree:gap-3 xthree:py-3">
      {current ? (
        <>
          <button
            className="xthree:self-start xthree:rounded-full xthree:px-3 xthree:py-2"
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
          <div className="xthree:flex xthree:flex-wrap xthree:items-center xthree:gap-2">
            <button
              className="xthree:rounded-full xthree:bg-[#1d9bf0] xthree:px-4 xthree:py-2.5 xthree:font-semibold xthree:text-white xthree:disabled:opacity-50"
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
            className="xthree:w-full xthree:rounded-xl xthree:border xthree:border-current/20 xthree:bg-transparent xthree:p-3"
            placeholder="Buscar nome ou @usuário"
            aria-label={"Buscar membros"}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {copyEnabled && (
            <div className="xthree:flex xthree:flex-wrap xthree:items-center xthree:gap-2">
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
            <div className="xthree:rounded-2xl xthree:border xthree:border-current/15 xthree:p-4">
              <div className="xthree:flex xthree:items-center xthree:justify-between">
                <strong>Copiar usuários</strong>
                <small>
                  {copyProgress.done + copyProgress.skipped}/
                  {copyProgress.total}
                </small>
              </div>
              <progress
                className="xthree:my-3 xthree:w-full xthree:accent-[#1d9bf0]"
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
                  className="xthree:mt-3 xthree:rounded-full xthree:border xthree:border-current/20 xthree:px-4 xthree:py-2"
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
            <div className="xthree:flex xthree:flex-wrap xthree:items-center xthree:gap-2">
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
                className="xthree:rounded-full xthree:bg-[#1d9bf0] xthree:px-4 xthree:py-2.5 xthree:font-semibold xthree:text-white xthree:disabled:opacity-50"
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
                <div
                  role="status"
                  className="xthree:w-full xthree:rounded-xl xthree:border xthree:border-current/20 xthree:p-3"
                >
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
              className="xthree:flex xthree:items-center xthree:gap-3 xthree:rounded-xl xthree:border xthree:border-current/10 xthree:p-3 xthree:transition-colors xthree:hover:bg-current/5"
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
                  className="xthree:size-10 xthree:rounded-full"
                  src={m.avatar}
                  alt=""
                  loading="lazy"
                />
              )}
              <NativeLink href={"/" + m.handle}>
                <strong>{m.name}</strong>
                <small>@{m.handle}</small>
              </NativeLink>
            </div>
          ))}
        </>
      ) : (
        <>
          <h3 className="xthree:text-xl xthree:font-bold xthree:tracking-tight">
            Minhas listas <small>{ownLists.length} listas próprias</small>
          </h3>
          <div className="xthree:flex xthree:flex-wrap xthree:items-center xthree:gap-2">
            <button
              className="xthree:rounded-full xthree:bg-[#1d9bf0] xthree:px-4 xthree:py-2.5 xthree:font-semibold xthree:text-white xthree:disabled:opacity-50"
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
          <div className="xthree:grid xthree:gap-2">
            <label className="xthree:grid xthree:gap-1">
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
            className="xthree:w-full xthree:rounded-xl xthree:border xthree:border-current/20 xthree:bg-transparent xthree:p-3"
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
              className="xthree:flex xthree:flex-col xthree:gap-2"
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
              <div
                key={group.key}
                className="xthree:flex xthree:flex-col xthree:gap-2"
              >
                <div className="xthree:flex xthree:items-center xthree:justify-between xthree:py-2">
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
