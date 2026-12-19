import { useEffect, useRef, useState } from "react";
import {
  collectVisibleLikes,
  isOwnLikesTimeline,
  ownLikesPath,
  splitLikes,
  type RelayLike,
} from "./relay-likes";
import {
  clearLikesHistory,
  readLikesHistory,
  writeLikesHistory,
} from "./relay-likes-history";
import { storageKey } from "./channel";

type Props = {
  enabled: boolean;
  account: string;
  destination: string;
  enqueue: (rows: RelayLike[]) => Promise<number>;
};

function delay(ms: number) {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

export function RelayLikesPanel({
  enabled,
  account,
  destination,
  enqueue,
}: Props) {
  const scope = JSON.stringify([account, destination]);

  const [running, setRunning] = useState(false);
  const [captured, setCaptured] = useState(0);
  const [queued, setQueued] = useState(0);
  const [message, setMessage] = useState("");
  const [updatedAt, setUpdatedAt] = useState(0);

  const stop = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      const history = readLikesHistory(scope);

      setCaptured(history.ids.length);
      setQueued(history.queued);
      setUpdatedAt(history.updatedAt);
      setMessage("");
    } catch (error) {
      setMessage(String(error));
    }

    return () => stop.current?.abort();
  }, [scope, enabled]);

  const navigate = () => {
    if (isOwnLikesTimeline()) {
      setMessage("Você já está na página de curtidas.");
      return;
    }

    const path = ownLikesPath();

    if (!path) {
      setMessage("Não foi possível identificar seu perfil.");
      return;
    }

    location.assign(path);
  };

  const start = async () => {
    if (stop.current || !enabled) return;

    if (!isOwnLikesTimeline()) {
      navigate();
      return;
    }

    if (!navigator.locks) {
      setMessage("Web Locks indisponível.");
      return;
    }

    const controller = new AbortController();

    stop.current = controller;
    setRunning(true);
    setMessage("Preparando importação...");

    try {
      await navigator.locks.request(
        storageKey(`relay:likes-import:${account}`),
        { ifAvailable: true },
        async (lock) => {
          if (!lock) {
            throw Error("Já existe uma importação em outra aba.");
          }

          const history = readLikesHistory(scope);
          const seen = new Set(history.ids);
          const session = new Set<string>();

          let total = history.queued;
          let idle = 0;

          window.scrollTo({
            top: 0,
            behavior: "instant",
          });

          await delay(1500);

          while (!controller.signal.aborted) {
            if (!isOwnLikesTimeline()) {
              throw Error("Timeline alterada.");
            }

            const visible = collectVisibleLikes();

            const discovered = visible.filter((row) => !session.has(row.id));

            for (const row of discovered) {
              session.add(row.id);
            }

            const pending = discovered.filter((row) => !seen.has(row.id));

            for (const batch of splitLikes(pending)) {
              controller.signal.throwIfAborted();

              total += await enqueue(batch);

              for (const row of batch) {
                seen.add(row.id);
              }

              writeLikesHistory(scope, seen, total, history.startedAt);

              setCaptured(seen.size);
              setQueued(total);
              setUpdatedAt(Date.now());
            }

            setMessage(`${session.size} tweets percorridos nesta sessão.`);

            idle = discovered.length ? 0 : idle + 1;

            if (idle >= 12) {
              setMessage(
                "Nenhum novo tweet encontrado. " +
                  "Checkpoint salvo. A fila continua ativa.",
              );
              break;
            }

            window.scrollBy({
              top: Math.max(250, window.innerHeight * 0.65),
              behavior: "instant",
            });

            await delay(1500);
          }
        },
      );
    } catch (error) {
      setMessage(String(error));
    } finally {
      if (controller.signal.aborted) {
        setMessage("Captura pausada. Checkpoint preservado.");
      }

      stop.current = null;
      setRunning(false);
    }
  };

  const reset = async () => {
    if (running || !navigator.locks) return;

    try {
      await navigator.locks.request(
        storageKey(`relay:likes-import:${account}`),
        { ifAvailable: true },
        async (lock) => {
          if (!lock) {
            throw Error("Importação ativa em outra aba.");
          }

          clearLikesHistory(scope);

          setCaptured(0);
          setQueued(0);
          setUpdatedAt(0);

          setMessage("Histórico limpo. Fila preservada.");
        },
      );
    } catch (error) {
      setMessage(String(error));
    }
  };

  const button = "native-action xthree:min-h-11";

  return (
    <section className="xthree:flex xthree:flex-col xthree:gap-3 xthree:rounded-xl xthree:border xthree:border-current/15 xthree:p-3">
      <strong>Importar meus likes</strong>

      <small className="xthree:opacity-70">
        Capture seus likes em lotes e envie pela fila persistente do Relay.
      </small>

      <div className="xthree:grid xthree:grid-cols-2 xthree:gap-2">
        <div className="xthree:rounded-lg xthree:bg-current/5 xthree:p-3">
          <strong className="xthree:text-xl xthree:tabular-nums">
            {captured}
          </strong>
          <div className="xthree:text-xs">Capturados</div>
        </div>

        <div className="xthree:rounded-lg xthree:bg-current/5 xthree:p-3">
          <strong className="xthree:text-xl xthree:tabular-nums">
            {queued}
          </strong>
          <div className="xthree:text-xs">Adicionados à fila</div>
        </div>
      </div>

      {running && (
        <div className="xthree:h-1 xthree:overflow-hidden xthree:rounded-full xthree:bg-current/10">
          <div className="xthree:h-full xthree:w-1/2 xthree:animate-pulse xthree:rounded-full xthree:bg-current/50" />
        </div>
      )}

      <button
        className={button}
        disabled={!enabled && !running}
        onClick={() => {
          if (running) {
            stop.current?.abort();
          } else {
            void start();
          }
        }}
      >
        {running
          ? "Pausar captura"
          : captured
            ? "Retomar importação"
            : "Importar meus likes"}
      </button>

      <button className={button} disabled={running} onClick={navigate}>
        Abrir meus likes
      </button>

      {updatedAt > 0 && captured > 0 && (
        <small className="xthree:opacity-60">
          Checkpoint: {new Date(updatedAt).toLocaleString()}
        </small>
      )}

      <small role="status">{message}</small>

      <button
        className="xthree:self-start xthree:text-xs xthree:opacity-60"
        disabled={running || !captured}
        onClick={() => void reset()}
      >
        Limpar histórico de captura
      </button>
    </section>
  );
}
