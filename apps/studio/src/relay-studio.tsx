"use client";

import { useEffect, useState } from "react";
import { relayRequest, type Section } from "./relay-request";
import { Button } from "@/components/ui/button";

type RelayTab = Exclude<Section, "channel-stats">;

const tabs: { id: RelayTab; label: string }[] = [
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

export function RelayStudio({ section, offset, status, destination, onChange }: {
  section: RelayTab;
  offset: number;
  status: string;
  destination: string;
  onChange: (patch: { relayTab?: RelayTab; relayOffset?: number; relayStatus?: string; relayDestination?: string }) => void;
}) {
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState("");
  const [stats, setStats] = useState<Record<string, unknown> | null>(null);
  useEffect(() => {
    if (section !== "channels") return;
    let active = true;
    void relayRequest({ data: { section: "channel-stats", offset: 0 } }).then(
      (result) => {
        if (!active) return;
        try { setStats(JSON.parse(result)); } catch { setStats(null); }
      },
      () => { if (active) setStats(null); },
    );
    return () => { active = false; };
  }, [section, revision]);
  const [channels, setChannels] = useState<Record<string, unknown>[]>([]);
  useEffect(() => {
    let active = true;
    void relayRequest({ data: { section: "channels", offset: 0 } }).then(
      (result) => {
        if (!active) return;
        try {
          setChannels(records(JSON.parse(result).channels));
        } catch {
          setChannels([]);
        }
      },
      () => { if (active) setChannels([]); },
    );
    return () => { active = false; };
  }, [revision]);
  useEffect(() => {
    let active = true;
    void relayRequest({ data: { section, offset, status: section === "queue" ? status : "", destination: ["queue", "deliveries"].includes(section) ? destination : "" } }).then(
      (result) => {
        if (!active) return;
        try {
          const parsed: unknown = JSON.parse(result);
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
            throw new Error("Invalid relay response");
          }
          setError("");
          setData(parsed as Record<string, unknown>);
        } catch {
          setData(null);
          setError("Resposta inválida do Relay.");
        }
      },
      () => { if (active) { setData(null); setError("Não foi possível consultar o Relay."); } },
    );
    return () => { active = false; };
  }, [section, offset, revision, status, destination]);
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
      <RelayFilters {...{ section, status, destination, onChange, channels }} />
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
            <RelayItem key={display(item.id ?? item.media_key ?? item.key) + index} {...{ item, section, stats, onChange }} />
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

function first(item: Record<string, unknown>, keys: string[]) {
  return keys.map((key) => item[key]).find((value) => value != null);
}
type Change = (patch: { relayTab?: RelayTab; relayOffset?: number; relayStatus?: string; relayDestination?: string }) => void;
function RelayFilters({section,status,destination,onChange,channels}: {section: RelayTab; status: string; destination: string; onChange: Change; channels: Record<string, unknown>[]}) {
  return <>
      {(section === "queue" || section === "deliveries") && (
        <div className="flex flex-wrap gap-2">
          {section === "queue" && (
            <select aria-label="Status" value={status} className="rounded-lg border border-white/10 bg-zinc-900 p-2 text-sm"
              onChange={(event) => onChange({ relayStatus: event.target.value, relayOffset: 0 })}>
              <option value="">Todos os status</option>
              {["queued", "processing", "retry", "uncertain", "sent", "failed", "cancelled"].map((value) => (
                <option key={value} value={value}>{value}</option>
              ))}
            </select>
          )}
          <select aria-label="Canal cadastrado" value={destination}
            className="max-w-full rounded-lg border border-white/10 bg-zinc-900 p-2 text-sm"
            onChange={(event) => onChange({ relayDestination: event.target.value, relayOffset: 0 })}>
            <option value="">Todos os canais</option>
            {destination && !channels.some((channel) => channel.key === destination) && (
              <option value={destination}>{destination}</option>
            )}
            {channels.filter((channel) => typeof channel.key === "string").map((channel) => (
              <option key={String(channel.key)} value={String(channel.key)}>
                {display(channel.name ?? channel.title ?? channel.key)}
              </option>
            ))}
          </select>
          <form className="flex gap-2" key={destination} onSubmit={(event) => {
            event.preventDefault();
            const value = String(new FormData(event.currentTarget).get("destination") ?? "").trim();
            if (!value || /^-?\d+(?::\d+)?$/.test(value)) onChange({ relayDestination: value, relayOffset: 0 });
          }}>
            <input name="destination" aria-label="Destino Telegram" placeholder="ID do canal ou tópico" defaultValue={destination} className="min-w-0 rounded-lg border border-white/10 bg-zinc-900 p-2 text-sm" />
            <Button type="submit" variant="outline">Filtrar</Button>
          </form>
        </div>
      )}
  </>;
}
function RelayItem({item,section,stats,onChange}: {item: Record<string, unknown>; section: RelayTab; stats: Record<string, unknown> | null; onChange: Change}) {
  return (
            <article
              className="space-y-1 rounded-xl border border-white/10 bg-zinc-900/50 p-4">
              <p className="break-all text-sm font-medium">{display(first(item, ["url", "canonical_url", "title", "name", "key", "media_key", "id"]))}</p>
              <p className="text-xs text-zinc-400">{display(first(item, ["destination", "telegram_chat_title", "channel_id", "provider"]))} · {display(item.status ?? item.media_type)}</p>
              {section === "channels" && (
                <div className="space-y-2">
                  {stats && records(stats.deliveries).filter((entry) => entry.destination === item.key).map((entry) => (
                    <p key={display(entry.destination)} className="text-sm">
                      {display(entry.media)} mídias · {display(entry.sends)} envios
                    </p>
                  ))}
                  {stats && records(stats.jobs).filter((entry) => entry.destination === item.key).map((entry) => (
                    <span key={display(entry.status)} className="mr-2 text-xs text-zinc-400">{display(entry.status)}: {display(entry.count)}</span>
                  ))}
                  <div className="flex gap-2">
                    <Button variant="outline" onClick={() => onChange({ relayTab: "deliveries", relayDestination: display(item.key), relayOffset: 0 })}>Enviados</Button>
                    <Button variant="outline" onClick={() => onChange({ relayTab: "queue", relayDestination: display(item.key), relayStatus: "", relayOffset: 0 })}>Fila</Button>
                  </div>
                </div>
              )}
              {typeof item.attempts === "number" && <p className="text-xs">Tentativas: {item.attempts}</p>}
              {typeof item.send_count === "number" && <p className="text-xs">Envios: {item.send_count}</p>}
            </article>
  );
}
