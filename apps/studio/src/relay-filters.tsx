"use client";
import { Button } from "@/components/ui/button";
import { display, type RelayTab, type Change } from "./relay-view-types";
export function RelayFilters({
  section,
  status,
  destination,
  onChange,
  channels,
}: {
  section: RelayTab;
  status: string;
  destination: string;
  onChange: Change;
  channels: Record<string, unknown>[];
}) {
  return (
    <>
      {(section === "queue" || section === "deliveries") && (
        <div className="flex flex-wrap gap-2">
          {section === "queue" && (
            <select
              aria-label="Status"
              value={status}
              className="rounded-lg border border-white/10 bg-zinc-900 p-2 text-sm"
              onChange={(event) =>
                onChange({ relayStatus: event.target.value, relayOffset: 0 })
              }
            >
              <option value="">Todos os status</option>
              {[
                "queued",
                "processing",
                "retry",
                "uncertain",
                "sent",
                "failed",
                "cancelled",
              ].map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          )}
          <select
            aria-label="Canal cadastrado"
            value={destination}
            className="max-w-full rounded-lg border border-white/10 bg-zinc-900 p-2 text-sm"
            onChange={(event) =>
              onChange({ relayDestination: event.target.value, relayOffset: 0 })
            }
          >
            <option value="">Todos os canais</option>
            {destination &&
              !channels.some((channel) => channel.key === destination) && (
                <option value={destination}>{destination}</option>
              )}
            {channels
              .filter((channel) => typeof channel.key === "string")
              .map((channel) => (
                <option key={String(channel.key)} value={String(channel.key)}>
                  {display(channel.name ?? channel.title ?? channel.key)}
                </option>
              ))}
          </select>
          <form
            className="flex gap-2"
            key={destination}
            onSubmit={(event) => {
              event.preventDefault();
              const value = String(
                new FormData(event.currentTarget).get("destination") ?? "",
              ).trim();
              if (!value || /^-?\d+(?::\d+)?$/.test(value))
                onChange({ relayDestination: value, relayOffset: 0 });
            }}
          >
            <input
              name="destination"
              aria-label="Destino Telegram"
              placeholder="ID do canal ou tópico"
              defaultValue={destination}
              className="min-w-0 rounded-lg border border-white/10 bg-zinc-900 p-2 text-sm"
            />
            <Button type="submit" variant="outline">
              Filtrar
            </Button>
          </form>
        </div>
      )}
    </>
  );
}
