"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useSearchLists } from "./search-list-catalog";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Download, RefreshCw, Copy } from "lucide-react";
import { useListPolling } from "./use-list-polling";
import { listRequest } from "./list-request";
import { ListUsers } from "./list-users";
import { ListCard } from "./list-card";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { ListAvatar } from "./search-list-avatar";
import { SyncPanel, type Sync } from "./sync-panel";

export type User = {
  id: string;
  profile: { username: string; name?: string; avatarUrl?: string };
  listIds: string[];
};
// oxlint-disable-next-line max-lines-per-function
export function ListManager({
  query,
  listSelection,
  onSelectionChange,
}: {
  query: string;
  listSelection: string;
  onSelectionChange: (id: string) => void;
}) {
  const catalog = useSearchLists();
  const lists = catalog.lists;
  const queryClient = useQueryClient();
  const [users, setUsers] = useState<User[]>([]);
  const [operations, setOperations] = useState<Sync[]>([]);
  const [refreshes, setRefreshes] = useState<Sync[]>([]);
  const [ownerScope, setOwnerScope] = useState("");
  const active = listSelection === "all" ? "" : listSelection;
  const detailOpen = listSelection !== "";
  const [memberQuery, setMemberQuery] = useState("");
  const owners = Array.from(
    new Map(
      lists
        .filter((list) => list.owner_id)
        .map((list) => [list.owner_id!, list.owner_id!]),
    ),
  );
  const scopedLists = ownerScope
    ? lists.filter((list) => list.owner_id === ownerScope)
    : lists;
  const activeList = scopedLists.find((l) => l.id === active);
  const [target, setTarget] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [status, setStatus] = useState("Carregando…");
  const [busy, setBusy] = useState(true);
  function selectList(id: string) {
    const selectedList = lists.find((list) => list.id === id);
    if (selectedList?.owner_id && selectedList.owner_id !== ownerScope)
      setOwnerScope(selectedList.owner_id);
    onSelectionChange(id);
    setSelected([]);
    setTarget("");
    setMemberQuery("");
  }
  async function load() {
    try {
      await queryClient.invalidateQueries({ queryKey: ["mosaico", "lists"] });
      const [u, o, r] = await Promise.all([
        listRequest({ data: { action: "users" } }),
        listRequest({ data: { action: "operations" } }),
        listRequest({ data: { action: "refresh-history" } }),
      ]);
      setOperations(o as Sync[]);
      setRefreshes(r as Sync[]);
      setUsers(u as User[]);
      setStatus("");
    } catch {
      setStatus("Não foi possível carregar os dados.");
    } finally {
      setBusy(false);
    }
  }
  useListPolling(setUsers, setOperations, setRefreshes, setStatus, setBusy);
  const visible = users.filter(
    (u) =>
      (!active || u.listIds.includes(active)) &&
      ((u.profile.name ?? "") + " " + u.profile.username)
        .toLowerCase()
        .includes((detailOpen ? memberQuery : query).toLowerCase()),
  );
  async function act(action: "refresh" | "copy" | "backup") {
    setBusy(true);
    try {
      if (action === "refresh")
        await listRequest({ data: { action, id: active } });
      if (action === "copy")
        await listRequest({
          data: {
            action,
            sourceListId: active,
            targetListId: target,
            userIds: selected,
          },
        });
      if (action === "backup") {
        const data = await listRequest({ data: { action } });
        const url = URL.createObjectURL(
          new Blob([JSON.stringify(data, null, 2)], {
            type: "application/json",
          }),
        );
        const a = document.createElement("a");
        a.href = url;
        a.download = "mosaico-lists-v1.json";
        a.click();
        URL.revokeObjectURL(url);
      }
      if (action !== "backup") {
        await queryClient.invalidateQueries({ queryKey: ["mosaico", "lists"] });
        const [o, r] = await Promise.all([
          listRequest({ data: { action: "operations" } }),
          listRequest({ data: { action: "refresh-history" } }),
        ]);
        setOperations(o as Sync[]);
        setRefreshes(r as Sync[]);
      }
      setStatus(
        action === "backup"
          ? "Backup exportado."
          : "Operação enviada para a fila de execução.",
      );
    } catch {
      setStatus("Não foi possível concluir a solicitação.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-5">
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-3xl border border-white/10 bg-zinc-900 p-5">
          <p className="text-xs text-zinc-400">Listas</p>
          <p className="text-3xl font-semibold">{lists.length}</p>
        </div>
        <div className="rounded-3xl border border-white/10 bg-zinc-900 p-5">
          <p className="text-xs text-zinc-400">Usuários</p>
          <p className="text-3xl font-semibold">{users.length}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-w-56 flex-1 flex-col gap-1 text-xs text-zinc-400">
          Conta X ativa no catálogo
          <select
            aria-label="Conta X ativa no catálogo"
            value={ownerScope}
            onChange={(event) => {
              setOwnerScope(event.target.value);
              if (
                active &&
                event.target.value &&
                !lists.some(
                  (list) =>
                    list.id === active && list.owner_id === event.target.value,
                )
              )
                selectList("all");
            }}
            className="rounded-xl border border-white/10 bg-zinc-900 p-2 text-sm text-white"
          >
            <option value="">Todas as contas (somente visualização)</option>
            {owners.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <Button
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void load();
          }}
          variant="outline"
        >
          <RefreshCw /> Recarregar
        </Button>
        <Button
          disabled={busy}
          onClick={() => void act("backup")}
          variant="outline"
        >
          <Download /> Backup
        </Button>
      </div>
      <details className="rounded-xl border border-white/10 p-3">
        <summary className="cursor-pointer text-sm font-medium">
          Sincronização
        </summary>
        <SyncPanel
          refreshes={refreshes}
          operations={operations}
          onResume={load}
        />
      </details>
      <p role="status" className="text-sm text-zinc-400">
        {status}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant={!active ? "secondary" : "outline"}
          onClick={() => {
            selectList("all");
          }}
        >
          Todos
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {scopedLists.map((l) => (
          <ListCard
            key={l.id}
            list={l}
            active={active === l.id}
            onSelect={() => selectList(l.id)}
          />
        ))}
      </div>
      <Dialog
        open={detailOpen}
        onOpenChange={(open) => {
          if (!open) onSelectionChange("");
        }}
      >
        <DialogContent className="flex h-[90dvh] max-w-[calc(100%-1rem)] flex-col gap-3 overflow-hidden p-4 sm:max-w-2xl">
          <div className="flex items-center gap-3 pr-10">
            {activeList && <ListAvatar list={activeList} />}
            <div>
              <DialogTitle>
                {activeList?.name ??
                  (active ? "Lista não encontrada" : "Todos os membros")}
              </DialogTitle>
              <DialogDescription>{visible.length} membros</DialogDescription>
            </div>
          </div>
          <input
            aria-label="Pesquisar membros"
            placeholder="Pesquisar membros"
            value={memberQuery}
            onChange={(e) => setMemberQuery(e.target.value)}
            className="rounded-xl border border-white/10 bg-zinc-900 p-3 text-base"
          />
          <p role="status" className="text-xs text-zinc-400">
            {status}
          </p>
          {active && (
            <div className="flex flex-wrap items-center gap-2">
              <Button disabled={busy} onClick={() => void act("refresh")}>
                <RefreshCw /> Atualizar no X
              </Button>
              <select
                aria-label="Lista de destino"
                className="rounded-xl border border-white/10 bg-zinc-900 p-2"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              >
                <option value="">Destino</option>
                {lists
                  .filter(
                    (l) =>
                      l.id !== active &&
                      Boolean(activeList?.owner_id) &&
                      l.owner_id === activeList?.owner_id &&
                      (!ownerScope || l.owner_id === ownerScope),
                  )
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
              </select>
              <Button
                disabled={
                  busy ||
                  !activeList?.owner_id ||
                  !target ||
                  !selected.length ||
                  selected.length > 80
                }
                onClick={() => void act("copy")}
              >
                <Copy /> Copiar {selected.length}
              </Button>
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <ListUsers
              activityAccount={ownerScope}
              visible={visible}
              lists={scopedLists}
              active={active}
              selected={selected}
              setSelected={setSelected}
              onListSelect={selectList}
            />
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
