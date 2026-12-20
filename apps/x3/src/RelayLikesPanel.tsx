import { useEffect, useRef, useState } from "react";
import type { RelayLike } from "./relay-likes";
import { fetchLikesPage } from "./list-api";
import { parseLikesPage } from "./relay-likes-page";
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

export function RelayLikesPanel({
  enabled,
  account,
  destination,
  enqueue,
}: Props) {
  const scope = JSON.stringify([account, destination]);

  const [running, setRunning] = useState(false);
  const [quantity, setQuantity] = useState("100");
  const [captured, setCaptured] = useState(0);
  const [queued, setQueued] = useState(0);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState(false);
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

  const start = async () => {
    if (stop.current || !enabled) return;

    const limit = Number(quantity);
    if (!Number.isSafeInteger(limit) || limit < 1) {
      setMessage("Informe uma quantidade inteira positiva.");
      return;
    }

    if (!navigator.locks) {
      setMessage("Web Locks indisponível.");
      return;
    }

    const controller = new AbortController();

    stop.current = controller;
    setRunning(true);
    setFailure(false);
    setMessage("Preparando importação…");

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
          let total = history.queued;
          let cursor = history.cursor;
          let imported = 0;
          const cursors = new Set<string>();

          while (!controller.signal.aborted && imported < limit) {
            const page = parseLikesPage(
              await fetchLikesPage(
                Math.min(20, limit - imported),
                cursor,
                controller.signal,
              ),
            );
            controller.signal.throwIfAborted();

            const pending = page.rows.filter((row) => !seen.has(row.id));
            const batch = pending.slice(0, limit - imported);

            if (batch.length) {
              total += await enqueue(batch);
              for (const row of batch) seen.add(row.id);
              imported += batch.length;
            }

            const partial = batch.length < pending.length;
            const repeated =
              page.cursor &&
              (page.cursor === cursor || cursors.has(page.cursor));
            const next = partial || repeated ? cursor : page.cursor;
            writeLikesHistory(scope, seen, total, history.startedAt, next);
            setCaptured(seen.size);
            setQueued(total);
            setUpdatedAt(Date.now());
            setMessage(`${imported} de ${limit} curtidas importadas.`);

            if (partial || imported >= limit) break;
            if (!page.cursor) {
              setMessage("Fim das curtidas. Fila preservada.");
              break;
            }
            if (repeated) {
              throw Error("Cursor repetido. Importação pausada.");
            }
            cursors.add(page.cursor);
            cursor = page.cursor;
          }
        },
      );
    } catch (error) {
      setFailure(true);
      const detail = error instanceof Error ? error.message : String(error);
      setMessage(detail + " · Checkpoint e fila preservados.");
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
        Importe diretamente do X, sem navegar ou rolar a página.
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

      <label className="xthree:flex xthree:flex-col xthree:gap-1">
        Quantidade de novas curtidas
        <input
          type="number"
          min={1}
          step={1}
          value={quantity}
          aria-label="Quantidade de novas curtidas"
          disabled={running}
          onChange={(event) => setQuantity(event.target.value)}
          className="xthree:rounded-xl xthree:border xthree:border-current/20 xthree:bg-transparent xthree:p-3"
        />
      </label>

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

      {updatedAt > 0 && captured > 0 && (
        <small className="xthree:opacity-60">
          Checkpoint: {new Date(updatedAt).toLocaleString()}
        </small>
      )}

      {message && (
        <div
          role={failure ? "alert" : "status"}
          className="xthree:rounded-lg xthree:border xthree:border-current/15 xthree:p-3"
        >
          {message}
        </div>
      )}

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
