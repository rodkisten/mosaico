"use client";

import { useEffect, useState } from "react";
import { relayRequest, type Section } from "./relay-request";
import { Button } from "@/components/ui/button";

const tabs: { id: Section; label: string }[] = [
  { id: "overview", label: "Visão geral" },
  { id: "queue", label: "Fila" },
  { id: "deliveries", label: "Enviados" },
  { id: "channels", label: "Canais" },
  { id: "media", label: "Mídias" },
];

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((item) => item && typeof item === "object")
    : [];
}

function display(value: unknown): string {
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : "—";
}

export function RelayStudio({ section, offset, onChange }: {
  section: Section;
  offset: number;
  onChange: (patch: { relayTab?: Section; relayOffset?: number }) => void;
}) {
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setData(null);
    setError("");
    void relayRequest({ data: { section, offset } }).then(
      (result) => {
        if (!active) return;
        try {
          const parsed: unknown = JSON.parse(result);
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
            throw new Error("Invalid relay response");
          }
          setData(parsed as Record<string, unknown>);
        } catch {
          setError("Resposta inválida do Relay.");
        }
      },
      () => { if (active) setError("Não foi possível consultar o Relay."); },
    );
    return () => { active = false; };
  }, [section, offset, revision]);
  const items = records(data?.items ?? data?.channels ?? data?.media);
  const jobs = records(data?.jobs);
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {tabs.map((tab) => (
          <Button key={tab.id} variant={section === tab.id ? "secondary" : "ghost"}
            onClick={() => { onChange({ relayTab: tab.id, relayOffset: 0 }); }}>
            {tab.label}
          </Button>
        ))}
        <Button variant="outline" onClick={() => setRevision((n) => n + 1)}>
          Atualizar
        </Button>
      </div>
      {error && <p role="alert" className="rounded-xl border border-red-500/30 p-4 text-sm text-red-400">{error}</p>}
      {!data && !error && <p role="status" className="text-sm text-zinc-400">Carregando…</p>}
      {section === "overview" && data && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {jobs.map((job) => (
            <div key={display(job.status)} className="rounded-xl border border-white/10 p-4">
              <p className="text-xs text-zinc-400">{display(job.status)}</p>
              <p className="text-2xl font-semibold tabular-nums">{display(job.count)}</p>
            </div>
          ))}
        </div>
      )}
      {section !== "overview" && data && (
        <div className="space-y-2">
          {items.length === 0 && <p className="text-sm text-zinc-400">Nenhum registro disponível.</p>}
          {items.map((item, index) => (
            <article key={display(item.id ?? item.media_key ?? item.key) + index}
              className="space-y-1 rounded-xl border border-white/10 bg-zinc-900/50 p-4">
              <p className="break-all text-sm font-medium">{display(item.url ?? item.canonical_url ?? item.title ?? item.name ?? item.media_key ?? item.id)}</p>
              <p className="text-xs text-zinc-400">{display(item.destination ?? item.telegram_chat_title ?? item.channel_id ?? item.provider)} · {display(item.status ?? item.media_type)}</p>
              {typeof item.attempts === "number" && <p className="text-xs">Tentativas: {item.attempts}</p>}
              {typeof item.send_count === "number" && <p className="text-xs">Envios: {item.send_count}</p>}
            </article>
          ))}
          <div className="flex gap-2">
            <Button variant="outline" disabled={offset === 0} onClick={() => onChange({ relayOffset: Math.max(0, offset - 50) })}>Anterior</Button>
            <Button variant="outline" disabled={typeof data.nextOffset !== "number"} onClick={() => onChange({ relayOffset: Number(data.nextOffset) })}>Próxima</Button>
          </div>
        </div>
      )}
    </section>
  );
}
