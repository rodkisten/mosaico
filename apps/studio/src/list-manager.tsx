"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Download, RefreshCw, Copy, Users } from "lucide-react";
import { listRequest } from "./list-request";

type List = {
  id: string;
  name: string;
  member_count: number;
  description: string;
};
type User = {
  id: string;
  profile: { username: string; name?: string; avatarUrl?: string };
  listIds: string[];
};
export function ListManager({ query }: { query: string }) {
  const [lists, setLists] = useState<List[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [active, setActive] = useState("");
  const [target, setTarget] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [status, setStatus] = useState("Carregando…");
  const [busy, setBusy] = useState(true);
  async function load() {
    try {
      const [l, u] = await Promise.all([
        listRequest({ data: { action: "lists" } }),
        listRequest({ data: { action: "users" } }),
      ]);
      setLists(l as List[]);
      setUsers(u as User[]);
      setStatus("");
    } catch {
      setStatus("Não foi possível carregar os dados.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      listRequest({ data: { action: "lists" } }),
      listRequest({ data: { action: "users" } }),
    ])
      .then(([l, u]) => {
        if (cancelled) return;
        setLists(l as List[]);
        setUsers(u as User[]);
        setStatus("");
      })
      .catch(() => {
        if (!cancelled) setStatus("Não foi possível carregar os dados.");
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  const visible = users.filter(
    (u) =>
      (!active || u.listIds.includes(active)) &&
      ((u.profile.name ?? "") + " " + u.profile.username)
        .toLowerCase()
        .includes(query.toLowerCase()),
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
      setStatus(
        action === "backup"
          ? "Backup exportado."
          : "Operação enviada para a fila do X3.",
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
      <div className="flex flex-wrap gap-2">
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
      <p role="status" className="text-sm text-zinc-400">
        {status}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant={!active ? "secondary" : "outline"}
          onClick={() => {
            setActive("");
            setSelected([]);
          }}
        >
          Todos
        </Button>
        {lists.map((l) => (
          <Button
            key={l.id}
            variant={active === l.id ? "secondary" : "outline"}
            onClick={() => {
              setActive(l.id);
              setSelected([]);
              setTarget("");
            }}
          >
            {l.name} · {l.member_count}
          </Button>
        ))}
      </div>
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
              .filter((l) => l.id !== active)
              .map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
          </select>
          <Button
            disabled={
              busy || !target || !selected.length || selected.length > 80
            }
            onClick={() => void act("copy")}
          >
            <Copy /> Copiar {selected.length}
          </Button>
        </div>
      )}
      <div className="overflow-hidden rounded-3xl border border-white/10 bg-zinc-900/50">
        {visible.length === 0 ? (
          <div className="p-8 text-center text-zinc-400">
            <Users className="mx-auto mb-3" />
            Nenhum usuário encontrado.
          </div>
        ) : (
          visible.map((u) => (
            <div
              key={u.id}
              className="flex items-center gap-3 border-b border-white/5 p-4 last:border-0"
            >
              {active && (
                <input
                  type="checkbox"
                  aria-label={"Selecionar " + u.profile.username}
                  checked={selected.includes(u.id)}
                  onChange={(e) =>
                    setSelected((s) =>
                      e.target.checked
                        ? [...s, u.id]
                        : s.filter((x) => x !== u.id),
                    )
                  }
                />
              )}
              {u.profile.avatarUrl ? (
                <img
                  src={u.profile.avatarUrl}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="size-11 rounded-full object-cover"
                />
              ) : (
                <div className="grid size-11 place-items-center rounded-full bg-zinc-800">
                  <Users className="size-5" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <a
                  href={
                    "https://x.com/" + encodeURIComponent(u.profile.username)
                  }
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium"
                >
                  {u.profile.name || u.profile.username}
                </a>
                <p className="truncate text-xs text-zinc-400">
                  @{u.profile.username}
                </p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {u.listIds.map((id) => (
                    <span
                      key={id}
                      className="rounded-full bg-zinc-800 px-2 py-1 text-[10px]"
                    >
                      {lists.find((l) => l.id === id)?.name ?? id}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
