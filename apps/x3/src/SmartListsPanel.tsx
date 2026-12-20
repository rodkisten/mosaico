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
import { accountId } from "./list-cache";
import { readSmartLists, updateSmartLists } from "./smart-list-store";
import type { SmartListSchedule } from "./smart-list-store";
import type { List } from "./list-cache";
import { ownedLists } from "./list-api";
import { previewSmartList } from "./smart-list-preview";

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
  const [history, setHistory] = useState<SmartListRun[]>([]);
  const [rules, setRules] = useState<SmartListSchedule[]>([]);
  const [interval, setIntervalMinutes] = useState(15);
  const [editing, setEditing] = useState<string | null>(null);
  const [allowRemovals, setAllowRemovals] = useState(false);

  useEffect(() => {
    if (!owner) return;
    const refresh = () => {
      try {
        setRules(readSmartLists(owner));
        setHistory(readSmartListHistory(owner));
      } catch (cause) {
        setError(String(cause));
      }
    };
    refresh();
    const timer = setInterval(refresh, 2000);
    return () => clearInterval(timer);
  }, [owner]);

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
    <details className="rounded-xl border border-current/15 p-3">
      <summary className="cursor-pointer font-semibold">
        Smart Lists
      </summary>
      <fieldset
        disabled={busy}
        className="mt-3 grid gap-3"
      >
        <label>
          Lista master
          <select
            aria-label="Lista master"
            className="w-full rounded-lg border border-current/20 bg-transparent px-3 py-2"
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
        <div className="grid gap-1">
          <strong>Origens · {sources.length} selecionadas</strong>
          <small>Somente listas próprias podem ser origens.</small>
          <Input
            aria-label="Buscar listas de origem"
            placeholder="Buscar origem…"
            className="w-full rounded-lg border border-current/20 bg-transparent px-3 py-2"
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
        <div className="max-h-56 overflow-y-auto rounded-lg border border-current/15 p-2">
          {lists
            .filter(
              (list) =>
                list.id !== target &&
                list.name
                  .toLowerCase()
                  .includes(sourceQuery.trim().toLowerCase()),
            )
            .map((list) => (
              <label key={list.id} className="flex items-center gap-2 py-2">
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
                <span className="min-w-0 flex-1 break-words">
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
        <label className="grid gap-1">
          Intervalo (minutos)
          <Input
            type="number"
            aria-label="Intervalo (minutos)"
            min={1}
            step={1}
            value={interval}
            onChange={(event) => setIntervalMinutes(Number(event.target.value))}
            className="w-full rounded-lg border border-current/20 bg-transparent px-3 py-2"
          />
        </label>
        <label className="flex items-center gap-2 py-2">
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
      <div className="mt-3 grid gap-2">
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
              <div className="my-2 grid gap-2">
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
            <div className="flex flex-wrap gap-2">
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
      <details className="mt-3 rounded-xl border border-current/15 p-3">
        <summary>Histórico de sincronização ({history.length})</summary>
        {history.slice(0, 20).map((run, index) => (
          <div
            key={run.ruleId + ":" + run.at + ":" + index}
            className="border-b border-current/10 py-2"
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
    </details>
  );
}
