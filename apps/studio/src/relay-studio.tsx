"use client";

import { useEffect, useState } from "react";
import { relayRequest } from "./relay-request";
import { Button } from "@/components/ui/button";

import { records, display, type RelayTab } from "./relay-view-types";
import { RelayFilters } from "./relay-filters";
import { RelayItem } from "./relay-item";

const tabs: { id: RelayTab; label: string }[] = [
  { id: "overview", label: "Visão geral" },
  { id: "queue", label: "Fila" },
  { id: "deliveries", label: "Enviados" },
  { id: "channels", label: "Canais" },
  { id: "media", label: "Mídias" },
];

export function RelayStudio({
  section,
  offset,
  status,
  destination,
  onChange,
}: {
  section: RelayTab;
  offset: number;
  status: string;
  destination: string;
  onChange: (patch: {
    relayTab?: RelayTab;
    relayOffset?: number;
    relayStatus?: string;
    relayDestination?: string;
  }) => void;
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
        try {
          setStats(JSON.parse(result));
        } catch {
          setStats(null);
        }
      },
      () => {
        if (active) setStats(null);
      },
    );
    return () => {
      active = false;
    };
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
      () => {
        if (active) setChannels([]);
      },
    );
    return () => {
      active = false;
    };
  }, [revision]);
  useEffect(() => {
    let active = true;
    void relayRequest({
      data: {
        section,
        offset,
        status: section === "queue" ? status : "",
        destination: ["queue", "deliveries"].includes(section)
          ? destination
          : "",
      },
    }).then(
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
      () => {
        if (active) {
          setData(null);
          setError("Não foi possível consultar o Relay.");
        }
      },
    );
    return () => {
      active = false;
    };
  }, [section, offset, revision, status, destination]);
  const items = records(data?.items ?? data?.channels ?? data?.media);
  const jobs = records(data?.jobs);
  return (
    <section className="space-y-4">
      <div className="flex items-center gap-2">
        <nav
          aria-label="Seções do Relay"
          className="flex min-w-0 flex-1 gap-1 overflow-x-auto overscroll-x-contain rounded-xl bg-muted/40 p-1"
        >
          {tabs.map((tab) => (
            <Button
              key={tab.id}
              aria-current={section === tab.id ? "page" : undefined}
              className="shrink-0 whitespace-nowrap"
              variant={section === tab.id ? "secondary" : "ghost"}
              onClick={() => {
                onChange({ relayTab: tab.id, relayOffset: 0 });
              }}
            >
              {tab.label}
            </Button>
          ))}
        </nav>
        <Button
          className="shrink-0"
          variant="outline"
          onClick={() => setRevision((n) => n + 1)}
        >
          Atualizar
        </Button>
      </div>
      <RelayFilters {...{ section, status, destination, onChange, channels }} />
      {error && (
        <p
          role="alert"
          className="rounded-xl border border-red-500/30 p-4 text-sm text-red-400"
        >
          {error}
        </p>
      )}
      {!data && !error && (
        <p role="status" className="text-sm text-zinc-400">
          Carregando…
        </p>
      )}
      {section === "overview" && data && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {jobs.map((job) => (
            <div
              key={display(job.status)}
              className="rounded-2xl border border-border bg-card p-4 shadow-sm"
            >
              <p className="text-xs text-zinc-400">
                {(
                  {
                    queued: "Na fila",
                    processing: "Processando",
                    retry: "Retentativas",
                    uncertain: "Incerto",
                    sent: "Enviados",
                    failed: "Falhas",
                    cancelled: "Cancelados",
                  } as Record<string, string>
                )[display(job.status)] ?? display(job.status)}
              </p>
              <p className="text-2xl font-semibold tabular-nums">
                {display(job.count)}
              </p>
            </div>
          ))}
        </div>
      )}
      {section !== "overview" && data && (
        <div className="space-y-2">
          {items.length === 0 && (
            <p className="text-sm text-zinc-400">Nenhum registro disponível.</p>
          )}
          {items.map((item, index) => (
            <RelayItem
              key={display(item.id ?? item.media_key ?? item.key) + index}
              {...{ item, section, stats, onChange }}
            />
          ))}
          <div className="flex gap-2">
            <Button
              variant="outline"
              disabled={offset === 0}
              onClick={() =>
                onChange({ relayOffset: Math.max(0, offset - 50) })
              }
            >
              Anterior
            </Button>
            <Button
              variant="outline"
              disabled={typeof data.nextOffset !== "number"}
              onClick={() => onChange({ relayOffset: Number(data.nextOffset) })}
            >
              Próxima
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
