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

// ============================================================================
// 🚨 AGENT: EXTRAIR `RelayLikesPanel` (LÓGICA DE IMPORT/LOCK) PARA `useRelayLikesImport` 🚨
// Motivo: Web Locks, AbortController, checkpoint e reset estão acoplados ao
// componente de UI.
// ============================================================================
export function RelayLikesPanel({
  enabled,
  account,
  destination,
  enqueue,
}: Props) {
  const scope = JSON.stringify([account, destination]);
  const lockName = storageKey(`relay:likes-import:${account}`);
  const roundKey = storageKey("relay:likes-round:" + scope);

  const [running, setRunning] = useState(false);
  const [imported, setImported] = useState(0);
  const [activeLimit, setActiveLimit] = useState(0);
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
      const round = JSON.parse(localStorage.getItem(roundKey) ?? "null");
      const validRound =
        Number.isSafeInteger(round?.limit) &&
        round.limit > 0 &&
        Number.isSafeInteger(round?.count) &&
        round.count >= 0 &&
        round.count <= round.limit;
      setImported(validRound ? round.count : 0);
      setActiveLimit(validRound ? round.limit : 0);
      setFailure(false);
      setMessage("");
    } catch (error) {
      setFailure(true);
      setMessage(String(error));
    }

    return () => {
      stop.current?.abort();
    };
  }, [scope, enabled, roundKey]);

  const start = async () => {
    if (stop.current || !enabled) return;

    const limit = Number(quantity);
    if (!Number.isSafeInteger(limit) || limit < 1) {
      setFailure(true);
      setMessage("Informe uma quantidade inteira positiva.");
      return;
    }

    if (!navigator.locks) {
      setFailure(true);
      setMessage("Web Locks indisponível.");
      return;
    }

    const controller = new AbortController();

    stop.current = controller;
    setActiveLimit(limit);
    setRunning(true);
    setImported(0);
    setFailure(false);
    setMessage("Preparando importação…");

    try {
      await navigator.locks.request(
        lockName,
        { ifAvailable: true },
        async (lock) => {
          if (!lock) {
            throw Error("Já existe uma importação em outra aba.");
          }

          localStorage.setItem(roundKey, JSON.stringify({ limit, count: 0 }));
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
              if (account !== accountId()) throw Error("Conta alterada");

              writeLikesHistory(
                scope,
                new Set(history.ids),
                history.queued,
                history.startedAt,
                history.cursor,
              );

              localStorage.setItem(roundKey, JSON.stringify({ limit, count }));
              if (controller.signal.aborted) return;

              setCaptured(history.ids.length);
              setQueued(history.queued);
              setUpdatedAt(history.updatedAt);
              setImported(count);
              setMessage(`${count} de ${limit} curtidas importadas.`);
            },
          });

          if (controller.signal.aborted) return;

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
      const aborted = controller.signal.aborted;
      const detail = error instanceof Error ? error.message : String(error);

      setFailure(!aborted);
      if (!aborted) {
        debug("relay-likes", "error", "import", detail);
        setMessage(detail + " · Checkpoint e fila preservados.");
      }
    } finally {
      if (controller.signal.aborted) {
        setFailure(false);
        setMessage("Captura pausada. Checkpoint preservado.");
      }

      stop.current = null;
      setRunning(false);
    }
  };

  const reset = async () => {
    if (stop.current || running) return;

    if (!navigator.locks) {
      setFailure(true);
      setMessage("Web Locks indisponível.");
      return;
    }

    setFailure(false);

    try {
      await navigator.locks.request(
        lockName,
        { ifAvailable: true },
        async (lock) => {
          if (!lock) {
            throw Error("Importação ativa em outra aba.");
          }

          clearLikesHistory(scope);
          localStorage.removeItem(roundKey);

          setCaptured(0);
          setQueued(0);
          setUpdatedAt(0);
          setImported(0);
          setActiveLimit(0);
          setMessage("Histórico limpo. Fila preservada.");
        },
      );
    } catch (error) {
      setFailure(true);
      setMessage(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <section className="xthree:flex xthree:flex-col xthree:gap-2 xthree:pt-3">
      <strong>Importar meus likes</strong>

      <small className="xthree:opacity-70">
        Importe diretamente do X, sem navegar ou rolar a página.
      </small>

      <div className="xthree:grid xthree:grid-cols-2 xthree:gap-2 xthree:rounded-lg xthree:bg-white/5 xthree:p-2">
        <div className="xthree:flex xthree:flex-col xthree:gap-0.5">
          <strong className="xthree:text-lg xthree:tabular-nums">
            {captured}
          </strong>
          <div className="xthree:text-xs">Capturados</div>
        </div>

        <div className="xthree:flex xthree:flex-col xthree:gap-0.5">
          <strong className="xthree:text-lg xthree:tabular-nums">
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

      {activeLimit > 0 && (
        <div className="xthree:flex xthree:flex-col xthree:gap-1">
          <small role="status">
            {running ? "Importando" : "Última rodada"}: {imported} de{" "}
            {activeLimit}
          </small>
          <Progress
            aria-label="Progresso da importação"
            className="xthree:w-full"
            max={activeLimit}
            value={imported}
          />
        </div>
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

      <details className="xthree:text-sm">
        <summary className="xthree:cursor-pointer xthree:opacity-70">
          Ações avançadas
        </summary>
        <Button
          variant="ghost"
          size="sm"
          disabled={running || !captured}
          onClick={() => {
            if (
              window.confirm(
                "Limpar checkpoint de captura? A fila será preservada.",
              )
            ) {
              void reset();
            }
          }}
        >
          Limpar histórico de captura
        </Button>
      </details>
    </section>
  );
}
