import { useEffect, useRef, useState } from "react";

export function useSearchAutosave(
  enabled: boolean,
  storageKey: string,
  snapshot: string,
) {
  const [status, setStatus] = useState("");
  const revision = useRef<number | null>(null);
  const baseline = useRef(snapshot);
  const busy = useRef(false);
  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    const report = (message: string) => {
      if (!disposed) setStatus(message);
    };
    const timer = window.setTimeout(async () => {
      if (busy.current || snapshot === baseline.current) return;
      const token = localStorage.getItem("mosaico.search.memory.token");
      if (!token) return;
      busy.current = true;
      try {
        const headers = {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        };
        if (revision.current === null) {
          const response = await fetch("/api/memory/drafts", {
            headers,
            cache: "no-store",
          });
          if (!response.ok) throw new Error("Memória indisponível");
          const rows = (await response.json()) as {
            revision: number;
            preferences: string;
          }[];
          const previous = localStorage.getItem(
            storageKey + ".remote-revision",
          );
          if (rows.length && previous !== String(rows[0].revision)) {
            report(
              "Rascunho remoto diferente. Abra a biblioteca para recuperar.",
            );
            return;
          }
          revision.current = rows[0]?.revision ?? 0;
        }
        const preferences = JSON.parse(snapshot);
        const response = await fetch("/api/memory/drafts", {
          method: "PATCH",
          headers,
          body: JSON.stringify({
            query: preferences.query,
            preferences,
            revision: revision.current,
          }),
        });
        if (response.status === 409) {
          revision.current = null;
          report("Conflito de revisão. Rascunho local preservado.");
          return;
        }
        if (!response.ok) throw new Error("Falha no autosave");
        const data = (await response.json()) as { revision: number };
        revision.current = data.revision;
        localStorage.setItem(
          storageKey + ".remote-revision",
          String(data.revision),
        );
        baseline.current = snapshot;
        report("Rascunho sincronizado");
      } catch {
        report("Rascunho salvo localmente");
      } finally {
        busy.current = false;
      }
    }, 900);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
    };
  }, [enabled, storageKey, snapshot]);
  return status;
}
