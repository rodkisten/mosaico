"use client";
import { RelayMediaPreview } from "./relay-media-preview";
import { Button } from "@/components/ui/button";
import {
  display,
  records,
  first,
  type RelayTab,
  type Change,
} from "./relay-view-types";
export function RelayItem({
  item,
  section,
  stats,
  onChange,
}: {
  item: Record<string, unknown>;
  section: RelayTab;
  stats: Record<string, unknown> | null;
  onChange: Change;
}) {
  return (
    <article className="space-y-1 rounded-xl border border-white/10 bg-zinc-900/50 p-3">
      <p
        className={
          section === "channels" ? "break-all text-sm font-medium" : "sr-only"
        }
      >
        {display(
          first(item, [
            "url",
            "canonical_url",
            "title",
            "name",
            "key",
            "media_key",
            "id",
          ]),
        )}
      </p>
      <p className="text-xs text-zinc-400">
        {display(
          first(item, [
            "destination",
            "telegram_chat_title",
            "channel_id",
            "provider",
          ]),
        )}{" "}
        · {display(item.status ?? item.media_type)}
      </p>
      {section !== "channels" && <RelayMediaPreview item={item} />}
      {section === "channels" && (
        <div className="space-y-2">
          {stats &&
            records(stats.deliveries)
              .filter((entry) => entry.destination === item.key)
              .map((entry) => (
                <p key={display(entry.destination)} className="text-sm">
                  {display(entry.media)} mídias · {display(entry.sends)} envios
                </p>
              ))}
          {stats &&
            records(stats.jobs)
              .filter((entry) => entry.destination === item.key)
              .map((entry) => (
                <span
                  key={display(entry.status)}
                  className="mr-2 text-xs text-zinc-400"
                >
                  {display(entry.status)}: {display(entry.count)}
                </span>
              ))}
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() =>
                onChange({
                  relayTab: "deliveries",
                  relayDestination: display(item.key),
                  relayOffset: 0,
                })
              }
            >
              Enviados
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                onChange({
                  relayTab: "queue",
                  relayDestination: display(item.key),
                  relayStatus: "",
                  relayOffset: 0,
                })
              }
            >
              Fila
            </Button>
          </div>
        </div>
      )}
      {typeof item.attempts === "number" && (
        <p className="text-xs">Tentativas: {item.attempts}</p>
      )}
      {typeof item.send_count === "number" && (
        <p className="text-xs">Envios: {item.send_count}</p>
      )}
    </article>
  );
}
