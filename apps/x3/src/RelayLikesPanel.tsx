import { useEffect, useRef, useState } from "react";
import {
  collectVisibleLikes,
  isLikesTimeline,
  splitLikes,
  type RelayLike,
} from "./relay-likes";

type Props = {
  enabled: boolean;
  account: string;
  enqueue: (rows: RelayLike[]) => Promise<number>;
};

export function RelayLikesPanel({ enabled, account, enqueue }: Props) {
  const [running, setRunning] = useState(false);
  const [captured, setCaptured] = useState(0);
  const [queued, setQueued] = useState(0);
  const [message, setMessage] = useState("");
  const stop = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => stop.current?.abort();
  }, [account, enabled]);

  const start = async () => {
    if (stop.current || !enabled) return;

    if (!isLikesTimeline()) {
      setMessage("Abra sua timeline de likes primeiro.");
      return;
    }

    const controller = new AbortController();
    const seen = new Set<string>();
    const path = location.pathname;

    stop.current = controller;
    setRunning(true);
    setCaptured(0);
    setQueued(0);
    setMessage("Capturando likes...");

    let idle = 0;

    try {
      while (!controller.signal.aborted) {
        if (location.pathname !== path) {
          throw Error("Timeline alterada.");
        }

        const rows = collectVisibleLikes().filter((row) => !seen.has(row.id));

        for (const batch of splitLikes(rows)) {
          controller.signal.throwIfAborted();

          const added = await enqueue(batch);

          for (const row of batch) {
            seen.add(row.id);
          }

          setCaptured(seen.size);
          setQueued((value) => value + added);
        }

        idle = rows.length ? 0 : idle + 1;

        if (idle >= 8) {
          setMessage(
            "Nenhum novo like encontrado. " + "A fila continuará processando.",
          );
          break;
        }

        window.scrollBy({
          top: Math.max(300, window.innerHeight * 0.75),
          behavior: "instant",
        });

        await new Promise<void>((resolve) => {
          window.setTimeout(resolve, 1500);
        });
      }
    } catch (error) {
      setMessage(
        controller.signal.aborted ? "Captura interrompida." : String(error),
      );
    } finally {
      if (controller.signal.aborted) {
        setMessage("Captura interrompida.");
      }

      stop.current = null;
      setRunning(false);
    }
  };

  return (
    <section className="xthree:flex xthree:flex-col xthree:gap-3 xthree:rounded-xl xthree:border xthree:border-current/15 xthree:p-3">
      <strong>Importar likes</strong>

      <small className="xthree:opacity-70">
        Percorra sua timeline e adicione os tweets à fila existente do Relay.
      </small>

      <div className="xthree:grid xthree:grid-cols-2 xthree:gap-2">
        <div className="xthree:rounded-lg xthree:bg-current/5 xthree:p-3">
          <strong className="xthree:text-xl">{captured}</strong>
          <div className="xthree:text-xs">Capturados</div>
        </div>

        <div className="xthree:rounded-lg xthree:bg-current/5 xthree:p-3">
          <strong className="xthree:text-xl">{queued}</strong>
          <div className="xthree:text-xs">Adicionados à fila</div>
        </div>
      </div>

      <button
        className="native-action xthree:min-h-11"
        disabled={!enabled}
        onClick={() => {
          if (running) {
            stop.current?.abort();
          } else {
            void start();
          }
        }}
      >
        {running ? "Interromper captura" : "Importar likes"}
      </button>

      {running && (
        <div className="xthree:h-1 xthree:overflow-hidden xthree:rounded-full xthree:bg-current/10">
          <div className="xthree:h-full xthree:w-1/2 xthree:animate-pulse xthree:rounded-full xthree:bg-current/50" />
        </div>
      )}

      <small role="status">{message}</small>
    </section>
  );
}
