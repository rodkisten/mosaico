import { useEffect, useState } from "react";
import type { List } from "./search-list-catalog";
import { Button } from "@/components/ui/button";

const key = "mosaico.search.catalog.v1";

export function parseCatalog(value: unknown): List[] {
  if (!Array.isArray(value) || value.length > 5000) {
    throw Error("Catálogo inválido");
  }
  const entries = new Map<string, List>();
  for (const item of value) {
    if (
      !item ||
      typeof item.id !== "string" ||
      !/^\d{1,25}$/.test(item.id) ||
      typeof item.name !== "string" ||
      item.name.length > 300
    ) {
      throw Error("Lista inválida");
    }
    const image = item.image_url ?? item.avatarUrl ?? item.avatar_url;
    entries.set(item.id, {
      id: item.id,
      name: item.name,
      member_count: 0,
      image_url:
        typeof image === "string" && /^https:\/\/pbs\.twimg\.com\//.test(image)
          ? image
          : null,
    });
  }
  return [...entries.values()];
}

export function useLocalCatalog() {
  const [lists, setLists] = useState<List[]>(() => {
    try {
      return parseCatalog(JSON.parse(localStorage.getItem(key) ?? "[]"));
    } catch {
      return [];
    }
  });
  const [error, setError] = useState("");
  async function refresh(token: string) {
    try {
      const response = await fetch("/api/catalog", {
        headers: { Authorization: "Bearer " + token },
        cache: "no-store",
      });
      if (!response.ok) throw Error("Catálogo: " + response.status);
      const next = parseCatalog(await response.json());
      localStorage.setItem(key, JSON.stringify(next));
      localStorage.setItem(key + ".token", token);
      setLists(next);
      setError("");
    } catch {
      setError("Não foi possível sincronizar as listas. Verifique a chave.");
    }
  }
  useEffect(() => {
    try {
      const token = localStorage.getItem(key + ".token");
      if (token) void refresh(token);
    } catch {
      // Storage is optional.
    }
  }, []);
  async function importFile(file: File) {
    try {
      if (file.size > 2_000_000) throw Error("Arquivo muito grande");
      const next = parseCatalog(JSON.parse(await file.text()));
      localStorage.setItem(key, JSON.stringify(next));
      setLists(next);
      setError("");
    } catch {
      setError("Não foi possível importar o catálogo.");
    }
  }
  function clear() {
    try {
      localStorage.removeItem(key);
      localStorage.removeItem(key + ".token");
      setLists([]);
      setError("");
    } catch {
      setError("Não foi possível limpar o catálogo.");
    }
  }
  return { lists, error, refresh, clear };
}

export function ExportCatalog({ lists }: { lists: List[] }) {
  return (
    <Button
      variant="outline"
      disabled={!lists.length}
      onClick={() => {
        const blob = new Blob([JSON.stringify(parseCatalog(lists))], {
          type: "application/json",
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = "mosaico-lists.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }}
    >
      Exportar listas para Search
    </Button>
  );
}
