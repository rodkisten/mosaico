import { useState } from "react";
export type Entry = {
  id?: string;
  name?: string;
  query?: string;
  kind?: string;
  value?: string;
  label?: string;
  sort?: string;
};
type Tab = "queries" | "history" | "favorites" | "drafts";

export function useSearchLibrary() {
  const [token, setToken] = useState(() => {
    try {
      return localStorage.getItem("mosaico.search.memory.token") ?? "";
    } catch {
      return "";
    }
  });
  const [tab, setTab] = useState<Tab>("queries");
  const [items, setItems] = useState<Entry[]>([]);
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

  return {
    token,
    setToken,
    tab,
    items,
    status,
    setStatus,
    busy,
    run,
  };
}
