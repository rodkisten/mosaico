import { Card } from "../components/ui/card";
import { Alert } from "../components/ui/alert";
import { Checkbox } from "../components/ui/checkbox";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import {
  approveSmartListRecovery,
  recoverSmartList,
} from "./smart-list-recovery";
import { readSmartListConflict } from "./smart-list-conflict";
import { useEffect, useState } from "react";
import { readSmartListHistory } from "./smart-list-history";
import type { SmartListRun } from "./smart-list-history";
import { readXCooldown } from "./x-rate-limit";
import { accountId, read } from "./list-cache";
import { readSmartLists, updateSmartLists } from "./smart-list-store";
import type { SmartListSchedule } from "./smart-list-store";
import type { List } from "./list-cache";
import { ownedLists } from "./list-api";
import { previewSmartList } from "./smart-list-preview";
import {
  cancelRemoteOperation,
  fetchRemoteOperationQueue,
  resumeRemoteOperation,
  type RemoteOperationRow,
} from "./smart-list-operations";

export function SmartListsPanel({
  destinations,
  defaultTarget,
}: {
  lists: List[];
  destinations: List[];
  defaultTarget: string;
}) {
  const lists = destinations;
  const [sources, setSources] = useState<string[]>([]);
  const [sourceQuery, setSourceQuery] = useState("");
  const [target, setTarget] = useState("");
  useEffect(() => {
    setTarget((old) =>
      destinations.some((list) => list.id === old)
        ? old
        : destinations.some((list) => list.id === defaultTarget)
          ? defaultTarget
          : "",
    );
  }, [defaultTarget, destinations]);
  const [busy, setBusy] = useState(false);
  const [reviewed, setReviewed] = useState<string | null>(null);

  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const owner = accountId();
  const [queues, setQueues] = useState<
    Record<
      string,
      { pending: string[]; confirmed: string[]; remote?: unknown[] }
    >
  >({});
  const [cooldown, setCooldown] = useState(0);
  const [history, setHistory] = useState<SmartListRun[]>([]);
  const [rules, setRules] = useState<SmartListSchedule[]>([]);
  const [remoteQueues, setRemoteQueues] = useState<
    Record<string, RemoteOperationRow[]>
  >({});
  const [interval, setIntervalMinutes] = useState(15);
  const [editing, setEditing] = useState<string | null>(null);
  const [allowRemovals, setAllowRemovals] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!owner) return;
    let active = true;
    const refresh = () => {
      try {
        const current = readSmartLists(owner);
        setRules(current);
        setCooldown(
          Math.max(0, Math.ceil((readXCooldown(owner) - Date.now()) / 1000)),
        );
        void Promise.all(
          current.map(async (rule) => {
            const queue = await read<{
              sources: string;
              pending: string[];
              confirmed: string[];
            } | null>("smart-list:pending:" + rule.targetId, null, owner);
            return [
              rule.id,
              queue?.sources === JSON.stringify([...rule.sourceIds].sort())
                ? queue
                : { pending: [], confirmed: [] },
            ] as const;
          }),
        )
          .then((entries) => {
            if (active && accountId() === owner)
              setQueues(Object.fromEntries(entries));
          })
          .catch(() => {});
        setHistory(readSmartListHistory(owner));
        void fetchRemoteOperationQueue(owner)
          .then((operations) => {
            const grouped: Record<string, RemoteOperationRow[]> = {};
            for (const operation of operations) {
              try {
                const payload = JSON.parse(operation.payload) as {
                  targetListId?: string;
                };
                if (!payload.targetListId) continue;
                (grouped[payload.targetListId] ??= []).push(operation);
              } catch {
                // Ignore malformed legacy payloads in the status view.
              }
            }
            if (active && accountId() === owner) setRemoteQueues(grouped);
          })
          .catch(() => {
            if (active && accountId() === owner) setRemoteQueues({});
          });
      } catch (cause) {
        setError(String(cause));
      }
    };
    refresh();
    const timer = setInterval(refresh, 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [owner]);

  async function controlRemoteOperation(
    operation: RemoteOperationRow,
    action: "resume" | "cancel",
  ) {
    if (!owner) return;
    setBusy(true);
    try {
      if (action === "resume") {
        await resumeRemoteOperation(owner, operation.id);
        setToast("Operação retomada na fila do Mosaico.");
      } else {
        await cancelRemoteOperation(owner, operation.id);
        setToast("Operação cancelada.");
      }
    } catch (cause) {
      setToast(
        "Não foi possível " +
          (action === "resume" ? "retomar" : "cancelar") +
          " a operação: " +
          String(cause),
      );
    } finally {
      setBusy(false);
    }
  }

  async function saveRule() {
    if (!owner || owner !== accountId()) return;
    if (
      editing &&
      readSmartListConflict(owner, editing) &&
      reviewed !== editing
    ) {
      setError("Regra bloqueada: revisão remota necessária.");
      return;
    }
    setBusy(true);
    try {
      const own = await ownedLists(AbortSignal.timeout(120_000));
      if (owner !== accountId()) throw Error("Conta alterada");
      const ownIds = new Set(own.map((list) => list.id));
      if (!sources.length || sources.includes(target)) {
        throw Error("Origens inválidas");
      }
      if ([target, ...sources].some((id) => !ownIds.has(id))) {
        throw Error("Origem ou destino não confirmado como lista própria.");
      }
      setRules(
        await updateSmartLists(owner, (old) => [
          ...old.filter((rule) => rule.id !== editing),
          {
            id: editing ?? crypto.randomUUID(),
            targetId: target,
            sourceIds: sources,
            intervalMs: interval * 60_000,
            nextRunAt: Date.now(),
            enabled: false,
            allowRemovals,
          },
        ]),
      );
      if (editing && reviewed === editing) {
        approveSmartListRecovery(owner, editing);
      }
      setReviewed(null);
      setEditing(null);
      setAllowRemovals(false);
      setStatus("Regra salva e pausada.");
      setError("");
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBusy(false);
    }
  }

  async function changeRule(id: string, action: "toggle" | "now" | "delete") {
    if (!owner || owner !== accountId()) return;
    if (readSmartListConflict(owner, id)) {
      setError("Regra bloqueada: revisão remota necessária.");
      return;
    }
    try {
      setRules(
        await updateSmartLists(owner, (old) =>
          action === "delete"
            ? old.filter((rule) => rule.id !== id)
            : old.map((rule) =>
                rule.id !== id
                  ? rule
                  : {
                      ...rule,
                      enabled:
                        action === "toggle" ? !rule.enabled : rule.enabled,
                      nextRunAt: Date.now(),
                    },
              ),
        ),
      );
      setError("");
    } catch (cause) {
      setError(String(cause));
    }
  }

  async function reviewConflict(id: string) {
    if (!owner || busy) return;

    setBusy(true);
    setError("");
    setReviewed(null);

    try {
      const updated = await recoverSmartList(owner, id);
      const rule = updated.find((item) => item.id === id);

      if (!rule) throw Error("Regra não encontrada");

      setRules(updated);
      setTarget(rule.targetId);
      setSources([...rule.sourceIds]);
      setIntervalMinutes(rule.intervalMs / 60_000);
      setAllowRemovals(false);
      setEditing(id);
      setReviewed(id);
      setStatus("Versão remota carregada. Revise antes de confirmar.");
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBusy(false);
    }
  }

  async function preview() {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const { plan } = await previewSmartList(
        { targetId: target, sourceIds: sources },
        AbortSignal.timeout(120_000),
      );
      setStatus(
        plan.complete
          ? `${plan.desiredCount} membros · +${plan.additions.length} · −${plan.removals.length}`
          : "Snapshot incompleto. Nenhuma alteração autorizada.",
      );
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="xthree:rounded-xl xthree:border xthree:border-current/10 xthree:p-3">
      <summary className="xthree:cursor-pointer xthree:font-semibold">
        Smart Lists
      </summary>
      <fieldset
        disabled={busy}
        className="xthree:mt-3 xthree:grid xthree:gap-3"
      >
        <label>
          Lista master
          <select
            aria-label="Lista master"
            className="xthree:w-full xthree:rounded-lg xthree:border xthree:border-current/20 xthree:bg-transparent xthree:px-3 xthree:py-2"
            value={target}
            onChange={(event) => {
              const id = event.target.value;
              setTarget(id);
              setSources((old) => old.filter((source) => source !== id));
              setStatus("");
            }}
          >
            <option value="">Selecione o destino</option>
            {destinations.map((list) => (
              <option key={list.id} value={list.id}>
                {list.name}
              </option>
            ))}
          </select>
        </label>
        <div className="xthree:grid xthree:gap-1">
          <strong>Origens · {sources.length} selecionadas</strong>
          <small>Somente listas próprias podem ser origens.</small>
          <Input
            aria-label="Buscar listas de origem"
            placeholder="Buscar origem…"
            className="xthree:w-full xthree:rounded-lg xthree:border xthree:border-current/20 xthree:bg-transparent xthree:px-3 xthree:py-2"
            value={sourceQuery}
            onChange={(event) => setSourceQuery(event.target.value)}
          />
        </div>
        <Button
          type="button"
          onClick={() => {
            setSources(
              lists.filter((list) => list.id !== target).map((list) => list.id),
            );
            setStatus("");
          }}
        >
          Selecionar todas as origens
        </Button>
        {sources.length > 0 && (
          <Button
            type="button"
            onClick={() => {
              setSources([]);
              setStatus("");
            }}
          >
            Limpar origens
          </Button>
        )}
        <div className="xthree:max-h-56 xthree:overflow-y-auto xthree:rounded-lg xthree:border xthree:border-current/15 xthree:p-2">
          {lists
            .filter(
              (list) =>
                list.id !== target &&
                list.name
                  .toLowerCase()
                  .includes(sourceQuery.trim().toLowerCase()),
            )
            .map((list) => (
              <label
                key={list.id}
                className="xthree:!flex xthree:!flex-row xthree:items-center xthree:gap-3 xthree:min-h-11"
              >
                <Checkbox
                  aria-label={list.name}
                  disabled={busy}
                  checked={sources.includes(list.id)}
                  onCheckedChange={(checked) => {
                    setSources((old) =>
                      checked
                        ? [...old, list.id]
                        : old.filter((id) => id !== list.id),
                    );
                    setStatus("");
                  }}
                />
                <span className="xthree:min-w-0 xthree:flex-1 xthree:break-words">
                  {list.name}
                </span>
              </label>
            ))}
        </div>
        <Button
          type="button"
          disabled={
            !destinations.some((list) => list.id === target) || !sources.length
          }
          className="native-action"
          onClick={() => void preview()}
        >
          {busy ? "Consultando…" : "Simular sincronização"}
        </Button>
        <label className="xthree:grid xthree:gap-1">
          Intervalo (minutos)
          <Input
            type="number"
            aria-label="Intervalo (minutos)"
            min={1}
            step={1}
            value={interval}
            onChange={(event) => setIntervalMinutes(Number(event.target.value))}
            className="xthree:w-full xthree:rounded-lg xthree:border xthree:border-current/20 xthree:bg-transparent xthree:px-3 xthree:py-2"
          />
        </label>
        <label className="xthree:flex xthree:items-center xthree:gap-2 xthree:py-2">
          <Checkbox
            aria-label="Autorizar remoção de membros ausentes de todas as origens"
            disabled={busy}
            checked={allowRemovals}
            onCheckedChange={(checked) => setAllowRemovals(checked)}
          />
          Autorizar remoção de membros ausentes de todas as origens
        </label>
        <Button
          type="button"
          disabled={
            !owner ||
            !destinations.some((list) => list.id === target) ||
            !sources.length ||
            !Number.isInteger(interval) ||
            interval < 1
          }
          onClick={() => void saveRule()}
          className="native-action x3-button-primary"
        >
          {editing ? "Salvar alterações e pausar" : "Salvar regra pausada"}
        </Button>
      </fieldset>
      {cooldown > 0 && (
        <Alert role="status">
          X em cooldown · {Math.floor(cooldown / 60)}m {cooldown % 60}s
        </Alert>
      )}
      <div className="xthree:mt-3 xthree:grid xthree:gap-2">
        {rules.map((rule) => (
          <Card key={rule.id} className="xthree:p-3">
            <strong>
              {lists.find((list) => list.id === rule.targetId)?.name ??
                rule.targetId}
            </strong>
            <p>
              {rule.sourceIds.length} origens · {rule.intervalMs / 60_000} min ·{" "}
              {owner && readSmartListConflict(owner, rule.id)
                ? "Bloqueada: revisão remota necessária"
                : rule.enabled
                  ? "Ativa"
                  : "Pausada"}
            </p>
            {owner && readSmartListConflict(owner, rule.id) && (
              <div className="xthree:my-2 xthree:grid xthree:gap-2">
                <p role="status">
                  A configuração remota precisa ser revisada. Nenhuma
                  sincronização será executada.
                </p>
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => void reviewConflict(rule.id)}
                  className="native-action"
                >
                  Carregar versão remota
                </Button>
              </div>
            )}
            {remoteQueues[rule.targetId]
              ?.filter(
                (operation) =>
                  operation.status === "pending" ||
                  operation.status === "running" ||
                  operation.status === "failed",
              )
              .slice(0, 3)
              .map((operation) => (
                <div
                  key={operation.id}
                  className="xthree:flex xthree:items-center xthree:justify-between xthree:gap-2 xthree:rounded-lg xthree:border xthree:border-current/10 xthree:px-2 xthree:py-2 xthree:text-xs"
                >
                  <span className="xthree:min-w-0 xthree:truncate">
                    Fila · {operation.status} · {operation.completed_count ?? 0}{" "}
                    concluídos
                  </span>
                  <span className="xthree:flex xthree:shrink-0 xthree:gap-1">
                    {operation.status === "failed" && (
                      <Button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void controlRemoteOperation(operation, "resume")
                        }
                      >
                        Retomar
                      </Button>
                    )}
                    {(operation.status === "pending" ||
                      operation.status === "running") && (
                      <Button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void controlRemoteOperation(operation, "cancel")
                        }
                      >
                        Cancelar
                      </Button>
                    )}
                  </span>
                </div>
              ))}
            {queues[rule.id] && (
              <div className="xthree:grid xthree:grid-cols-3 xthree:gap-2 xthree:text-sm">
                <span>{queues[rule.id]?.pending.length ?? 0} pendentes</span>
                <span>
                  {queues[rule.id]?.confirmed.length ?? 0} confirmados
                </span>
                <span>
                  {remoteQueues[rule.targetId]?.filter(
                    (operation) =>
                      operation.status === "pending" ||
                      operation.status === "running",
                  ).length ??
                    queues[rule.id]?.remote?.length ??
                    0}{" "}
                  na fila Mosaico
                </span>
              </div>
            )}
            <div className="xthree:flex xthree:flex-wrap xthree:gap-2">
              <Button
                type="button"
                onClick={() => {
                  setEditing(rule.id);
                  setTarget(rule.targetId);
                  setSources([...rule.sourceIds]);
                  setIntervalMinutes(rule.intervalMs / 60_000);
                  setAllowRemovals(rule.allowRemovals);
                  setStatus("");
                }}
              >
                Editar
              </Button>
              <Button
                type="button"
                disabled={rule.enabled}
                onClick={() => void changeRule(rule.id, "delete")}
              >
                Excluir regra
              </Button>
              <Button
                type="button"
                onClick={() => void changeRule(rule.id, "toggle")}
              >
                {rule.enabled ? "Pausar" : "Ativar"}
              </Button>
              <Button
                type="button"
                disabled={!rule.enabled}
                onClick={() => void changeRule(rule.id, "now")}
              >
                Marcar para sincronizar
              </Button>
            </div>
          </Card>
        ))}
      </div>
      <details className="xthree:mt-3 xthree:rounded-xl xthree:border xthree:border-current/15 xthree:p-3">
        <summary>Histórico de sincronização ({history.length})</summary>
        {history.slice(0, 20).map((run, index) => (
          <div
            key={run.ruleId + ":" + run.at + ":" + index}
            className="xthree:border-b xthree:border-current/10 xthree:py-2"
          >
            <p>
              {new Date(run.at).toLocaleString()} · {run.status}
            </p>
            <p>
              +{run.added} · −{run.removed}
            </p>
            {run.error && <p role="alert">{run.error}</p>}
          </div>
        ))}
      </details>
      {status && <Alert role="status">{status}</Alert>}
      {error && <Alert variant="destructive">{error}</Alert>}
      {toast && (
        <div
          role="status"
          className="xthree:fixed xthree:bottom-4 xthree:left-1/2 xthree:z-50 xthree:-translate-x-1/2 xthree:rounded-xl xthree:border xthree:border-current/20 xthree:bg-black xthree:px-4 xthree:py-3 xthree:text-sm xthree:shadow-2xl"
        >
          <span>{toast}</span>
          <button
            type="button"
            className="xthree:ml-3 xthree:opacity-70"
            onClick={() => setToast(null)}
            aria-label="Fechar notificação"
          >
            ×
          </button>
        </div>
      )}
    </details>
  );
}
