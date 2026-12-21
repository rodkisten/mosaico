"use client";
import {
  Combobox,
  ComboboxInput,
  ComboboxContent,
  ComboboxList,
  ComboboxItem,
  ComboboxEmpty,
} from "@/components/ui/combobox";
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
          <Combobox
            items={channels
              .filter((c) => typeof c.key === "string")
              .map((c) => ({
                value: String(c.key),
                label: display(c.name ?? c.title ?? c.key),
              }))}
            value={
              destination
                ? {
                    value: destination,
                    label: display(
                      channels.find((c) => c.key === destination)?.name ??
                        destination,
                    ),
                  }
                : null
            }
            isItemEqualToValue={(a, b) => a.value === b.value}
            onValueChange={(value) =>
              onChange({ relayDestination: value?.value ?? "", relayOffset: 0 })
            }
          >
            <ComboboxInput
              aria-label="Buscar canal"
              placeholder="Todos os canais"
              showClear
              className="min-w-0 flex-1"
            />
            <ComboboxContent>
              <ComboboxEmpty>Nenhum canal encontrado</ComboboxEmpty>
              <ComboboxList>
                {(channel: { value: string; label: string }) => (
                  <ComboboxItem key={channel.value} value={channel}>
                    {channel.label}
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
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
