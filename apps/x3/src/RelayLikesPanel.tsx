import { Card } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Progress } from "../components/ui/progress";
import { Alert } from "../components/ui/alert";
import { useEffect, useRef, useState } from "react";
import type { RelayLike } from "./relay-likes";
import { fetchLikesPage } from "./list-api";
import { parseLikesPage } from "./relay-likes-page";
import { importLikes } from "./relay-likes-import";
import { debug } from "./debug";
import { accountId } from "./list-cache";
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
  const [imported, setImported] = useState(0);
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
    setImported(0);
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

          const result = await importLikes({
            history: readLikesHistory(scope),
            limit,
            signal: controller.signal,
            fetchPage: async (count, cursor) => {
              if (account !== accountId()) throw Error("Conta alterada");
              return parseLikesPage(
                await fetchLikesPage(count, cursor, controller.signal),
              );
            },
            enqueue,
            checkpoint: (history, count) => {
              writeLikesHistory(
                scope,
                new Set(history.ids),
                history.queued,
                history.startedAt,
                history.cursor,
              );
              setCaptured(history.ids.length);
              setQueued(history.queued);
              setUpdatedAt(history.updatedAt);
              setImported(count);
              setMessage(`${count} de ${limit} curtidas importadas.`);
            },
          });
          const ending =
            result.reason === "end"
              ? "Fim das curtidas. Fila preservada."
              : result.reason === "page-budget"
                ? "Limite de páginas desta rodada. Retome para continuar."
                : `${result.imported} curtidas importadas. Fila preservada.`;
          setMessage(ending);
          debug(
            "relay-likes",
            "ok",
            "import",
            result.reason + " · " + result.imported,
          );
        },
      );
    } catch (error) {
      setFailure(!controller.signal.aborted);
      const detail = error instanceof Error ? error.message : String(error);
      if (!controller.signal.aborted)
        debug("relay-likes", "error", "import", detail);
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

  return (
    <Card className="xthree:p-3">
      <strong>Importar meus likes</strong>

      <small className="xthree:opacity-70">
        Importe diretamente do X, sem navegar ou rolar a página.
      </small>

      <div className="x3-metrics">
        <div className="x3-metric">
          <strong className="xthree:text-xl xthree:tabular-nums">
            {captured}
          </strong>
          <div className="xthree:text-xs">Capturados</div>
        </div>

        <div className="x3-metric">
          <strong className="xthree:text-xl xthree:tabular-nums">
            {queued}
          </strong>
          <div className="xthree:text-xs">Adicionados à fila</div>
        </div>
      </div>

      <label className="xthree:flex xthree:flex-col xthree:gap-1">
        Quantidade de novas curtidas
        <Input
          type="number"
          min={1}
          step={1}
          value={quantity}
          aria-label="Quantidade de novas curtidas"
          disabled={running}
          onChange={(event) => setQuantity(event.target.value)}
          className="xthree:min-h-11"
        />
      </label>

      {running && (
        <Progress
          aria-label="Progresso da importação"
          className="xthree:w-full"
          max={Number(quantity)}
          value={imported}
        />
      )}

      <Button
        variant={running ? "outline" : "default"}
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
      </Button>

      {updatedAt > 0 && captured > 0 && (
        <small className="xthree:opacity-60">
          Checkpoint: {new Date(updatedAt).toLocaleString()}
        </small>
      )}

      {message && (
        <Alert
          role={failure ? "alert" : "status"}
          variant={failure ? "destructive" : "default"}
        >
          {message}
        </Alert>
      )}

      <Button
        variant="ghost"
        size="sm"
        className="xthree:self-start"
        disabled={running || !captured}
        onClick={() => void reset()}
      >
        Limpar histórico de captura
      </Button>
    </Card>
  );
}
