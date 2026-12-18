import { ListAvatar } from "./search-list-avatar";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { useSearchLists } from "./search-list-catalog";

export function ListPicker({
  catalog,
  value,
  onChange,
}: {
  catalog: ReturnType<typeof useSearchLists>;
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const { lists, status, retry } = catalog;
  return (
    <details className="rounded-xl border p-3">
      <summary className="cursor-pointer text-sm font-medium">
        {value.length} listas excluídas
      </summary>
      <div className="mt-3 space-y-2">
        <div className="flex flex-wrap gap-2">
          {value.map((id) => (
            <Button
              key={id}
              size="sm"
              variant="secondary"
              onClick={() => onChange(value.filter((v) => v !== id))}
            >
              {lists.find((l) => l.id === id)?.name ?? "Lista não identificada"}{" "}
              ×
            </Button>
          ))}
        </div>
        <Input
          placeholder="Buscar listas"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {status === "loading" && <p role="status">Carregando listas…</p>}
        {status === "error" && (
          <Button variant="outline" onClick={retry}>
            Falha ao carregar. Tentar novamente
          </Button>
        )}
        <div className="max-h-64 space-y-2 overflow-y-auto">
          {lists
            .filter((l) => l.name.toLowerCase().includes(search.toLowerCase()))
            .map((l) => (
              <label
                key={l.id}
                className="flex items-center gap-3 rounded-lg p-2"
              >
                <input
                  type="checkbox"
                  checked={value.includes(l.id)}
                  onChange={(e) =>
                    onChange(
                      e.target.checked
                        ? [...value, l.id]
                        : value.filter((id) => id !== l.id),
                    )
                  }
                />
                <ListAvatar list={l} />
                <span className="flex-1">{l.name}</span>
                <span className="text-xs text-muted-foreground">
                  {l.member_count}
                </span>
              </label>
            ))}
        </div>
      </div>
    </details>
  );
}
