import { useState } from "react";

type Entry = {
  id?: string;
  name?: string;
  query?: string;
  kind?: string;
  value?: string;
  label?: string;
  sort?: string;
};
type Tab = "queries" | "history" | "favorites" | "drafts";

export function SearchLibrary({
  query,
  result,
  onLoad,
}: {
  query: string;
  result: string;
  onLoad: (query: string) => void;
}) {
  const [token, setToken] = useState(() => {
    try {
      return localStorage.getItem("mosaico.search.memory.token") ?? "";
    } catch {
      return "";
    }
  });
  const [tab, setTab] = useState<Tab>("queries");
  const [items, setItems] = useState<Entry[]>([]);
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<Entry | null>(null);
  const [favorite, setFavorite] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  async function request(path: Tab, method = "GET", body?: object) {
    const response = await fetch("/api/memory/" + path, {
      method,
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    if (!response.ok)
      throw new Error("Memória indisponível (" + response.status + ")");
    return response.json();
  }
  async function run(path: Tab, method = "GET", body?: object) {
    setBusy(true);
    setStatus("");
    try {
      if (method !== "GET") await request(path, method, body);
      const data = await request(path);
      if (!Array.isArray(data)) throw new Error("Resposta inválida");
      setItems(data);
      setTab(path);
      setStatus("Sincronizado");
    } catch (error) {
      setStatus(
        error instanceof Error ? error.message : "Falha na sincronização",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="rounded-xl border bg-card p-3">
      <summary className="cursor-pointer font-medium">
        Biblioteca de pesquisas
      </summary>
      <div className="mt-3 space-y-3">
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            try {
              localStorage.setItem("mosaico.search.memory.token", token);
            } catch {
              /* optional storage */
            }
            void run(tab);
          }}
        >
          <input
            type="password"
            aria-label="Chave da memória"
            placeholder="Chave da memória"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            className="min-w-0 flex-1 rounded-lg border bg-background px-2 py-1 !text-base"
          />
          <button disabled={!token || busy} className="rounded-lg border px-3">
            Conectar
          </button>
        </form>
        <div className="flex flex-wrap gap-1">
          {(
            [
              ["queries", "Salvas"],
              ["history", "Histórico"],
              ["favorites", "Favoritos"],
              ["drafts", "Rascunho"],
            ] as const
          ).map(([key, label]) => (
            <button
              type="button"
              key={key}
              disabled={!token || busy}
              onClick={() => void run(key)}
              className={
                "rounded-full px-3 py-1.5 " +
                (tab === key
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted")
              }
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "queries" && (
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void run("queries", editing ? "PUT" : "POST", {
                id: editing?.id,
                name,
                query: editing?.query ?? result,
              });
              setEditing(null);
              setName("");
            }}
          >
            <input
              aria-label="Nome da pesquisa"
              placeholder="Nome da pesquisa"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={160}
              className="min-w-0 flex-1 rounded-lg border bg-background px-2 !text-base"
            />
            <button
              disabled={
                !token || busy || !name.trim() || !(editing?.query ?? result)
              }
              className="rounded-md bg-primary px-3 py-2 text-primary-foreground"
            >
              {editing ? "Renomear" : "Salvar"}
            </button>
          </form>
        )}
        {tab === "favorites" && (
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const match = /^(from:|list:|#)(.+)$/.exec(favorite.trim());
              if (
                !match ||
                !/^(?:[\\p{L}\\p{N}_]+)$/u.test(match[2]) ||
                (match[1] === "list:" && !/^\\d+$/.test(match[2]))
              ) {
                setStatus("Use from:usuario, list:ID ou #hashtag");
                return;
              }
              void run("favorites", "POST", {
                kind:
                  match[1] === "from:"
                    ? "user"
                    : match[1] === "list:"
                      ? "list"
                      : "hashtag",
                value: match[2],
              });
              setFavorite("");
            }}
          >
            <input
              aria-label="Novo favorito"
              placeholder="from:usuario ou #hashtag"
              value={favorite}
              onChange={(event) => setFavorite(event.target.value)}
              className="min-w-0 flex-1 rounded-lg border bg-background px-2 !text-base"
            />
            <button
              disabled={!token || busy || !favorite.trim()}
              className="rounded-lg border px-3 py-2"
            >
              Adicionar
            </button>
          </form>
        )}
        {tab === "drafts" && (
          <button
            type="button"
            disabled={!token || busy}
            className="rounded-lg border px-3 py-2"
            onClick={() => void run("drafts", "PUT", { query })}
          >
            Salvar rascunho
          </button>
        )}
        <div className="divide-y">
          {items.map((item, index) => (
            <div
              key={item.id ?? item.kind + ":" + item.value + ":" + index}
              className="flex items-center gap-2 py-2"
            >
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                onClick={() => {
                  if (item.query) onLoad(item.query);
                  else if (item.value)
                    onLoad(
                      query +
                        " " +
                        (item.kind === "list"
                          ? "list:"
                          : item.kind === "user"
                            ? "from:"
                            : "#") +
                        item.value,
                    );
                }}
              >
                <span className="block truncate font-medium">
                  {item.name ?? item.label ?? item.value ?? item.query}
                </span>
                {item.name && (
                  <span className="block truncate text-xs text-muted-foreground">
                    {item.query}
                  </span>
                )}
              </button>
              {tab === "queries" && (
                <button
                  type="button"
                  className="px-2 text-muted-foreground"
                  onClick={() => {
                    setEditing(item);
                    setName(item.name ?? "");
                  }}
                >
                  Editar
                </button>
              )}
              {tab !== "drafts" && (
                <button
                  type="button"
                  aria-label="Excluir item"
                  disabled={busy}
                  className="px-2 text-rose-400"
                  onClick={() =>
                    void run(
                      tab,
                      "DELETE",
                      tab === "favorites"
                        ? { kind: item.kind, value: item.value }
                        : { id: item.id },
                    )
                  }
                >
                  ×
                </button>
              )}
            </div>
          ))}
        </div>
        <p role="status" className="text-xs text-muted-foreground">
          {busy ? "Sincronizando…" : status}
        </p>
      </div>
    </details>
  );
}
