import { createSmartListProgress, smartListError } from "./smart-list-progress";
import { readSmartListConflict } from "./smart-list-conflict";
import { acquireSmartListLease } from "./smart-list-lease";
import { syncSmartListRules } from "./smart-list-rule-sync";
import {
  flushSmartListHistory,
  readSmartListHistory,
  recordSmartListRun,
} from "./smart-list-history";
import { readXCooldown } from "./x-rate-limit";
import { accountId } from "./list-cache";
import { SmartListOwnershipError } from "./smart-list-preview";
import { executeSmartListStep } from "./smart-list-executor";
import { subscribeSocialActions } from "./social-events";
import { readSmartLists, updateSmartLists } from "./smart-list-store";

export function startSmartListScheduler(
  owner: string,
  onError: (error: unknown) => void,
) {
  const controller = new AbortController();
  const { signal } = controller;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;

  async function tick() {
    if (running || signal.aborted) return;
    if (accountId() !== owner) {
      stop();
      return;
    }
    running = true;
    try {
      if (!navigator.locks) throw Error("Agendador exclusivo indisponível");
      await navigator.locks.request(
        "x3-smart-list-scheduler:" + owner,
        { ifAvailable: true },
        async (lock) => {
          if (!lock || signal.aborted || accountId() !== owner) return;
          const lease = await acquireSmartListLease(owner);
          try {
            await flushSmartListHistory(owner).catch(onError);
            await syncSmartListRules(owner);
            lease.assert();
            const abandoned = readSmartListHistory(owner).filter(
              (run) => run.status === "running" && run.id,
            );
            for (const run of abandoned) {
              await updateSmartLists(owner, (rules) =>
                rules.map((item) =>
                  item.id === run.ruleId && item.enabled
                    ? { ...item, nextRunAt: Date.now() }
                    : item,
                ),
              );
              recordSmartListRun(owner, {
                ...run,
                status: "interrupted",
                error:
                  "Execução anterior interrompida; nova consulta necessária.",
              });
            }
            const rule = readSmartLists(owner).find(
              (item) =>
                item.enabled &&
                !readSmartListConflict(owner, item.id) &&
                item.nextRunAt <= Date.now(),
            );
            if (!rule) return;
            await updateSmartLists(owner, (rules) =>
              rules.map((item) =>
                item.id === rule.id
                  ? { ...item, nextRunAt: Date.now() + item.intervalMs }
                  : item,
              ),
            );
            const assertRuleCurrent = () => {
              signal.throwIfAborted();
              lease.assert();
              if (readSmartListConflict(owner, rule.id)) {
                throw Error("Regra bloqueada para revisão");
              }
              const current = readSmartLists(owner).find(
                (item) => item.id === rule.id,
              );
              if (
                !current?.enabled ||
                current.targetId !== rule.targetId ||
                JSON.stringify(current.sourceIds) !==
                  JSON.stringify(rule.sourceIds) ||
                current.allowRemovals !== rule.allowRemovals
              )
                throw Error("Regra pausada ou alterada");
            };
            const startedAt = Date.now();
            const runId = crypto.randomUUID();
            const progress = createSmartListProgress();
            recordSmartListRun(owner, {
              id: runId,
              ruleId: rule.id,
              at: startedAt,
              status: "running",
              added: 0,
              removed: 0,
            });
            const result = await executeSmartListStep(
              rule,
              signal,
              rule.allowRemovals,
              assertRuleCurrent,
              (action) => {
                if (action === "add") {
                  progress.confirmAddition();
                } else {
                  progress.confirmRemoval();
                }

                recordSmartListRun(owner, {
                  id: runId,
                  ruleId: rule.id,
                  at: Date.now(),
                  status: "running",
                  ...progress.snapshot(),
                });
              },
            ).catch(async (error: unknown) => {
              if (
                error instanceof SmartListOwnershipError &&
                !signal.aborted &&
                accountId() === owner
              ) {
                await updateSmartLists(owner, (rules) =>
                  rules.map((item) =>
                    item.id === rule.id &&
                    item.targetId === rule.targetId &&
                    JSON.stringify(item.sourceIds) ===
                      JSON.stringify(rule.sourceIds)
                      ? { ...item, enabled: false }
                      : item,
                  ),
                );
              }
              const cooldown = readXCooldown(owner);
              if (
                !signal.aborted &&
                accountId() === owner &&
                cooldown > Date.now()
              ) {
                await updateSmartLists(owner, (rules) =>
                  rules.map((item) =>
                    item.id === rule.id && item.enabled
                      ? { ...item, nextRunAt: cooldown + 1000 }
                      : item,
                  ),
                );
              }
              recordSmartListRun(owner, {
                id: runId,
                ruleId: rule.id,
                at: Date.now(),
                status: signal.aborted ? "interrupted" : "failed",
                ...progress.snapshot(),
                error: smartListError(error),
              });
              throw error;
            });
            recordSmartListRun(owner, {
              id: runId,
              ruleId: rule.id,
              at: Date.now(),
              status: result.status,
              ...progress.snapshot(),
            });
            if (
              result.status === "stale" ||
              ((result.status === "added" || result.status === "removed") &&
                result.remaining)
            ) {
              await updateSmartLists(owner, (rules) =>
                rules.map((item) =>
                  item.id === rule.id && item.enabled
                    ? {
                        ...item,
                        nextRunAt: Math.min(
                          item.nextRunAt,
                          Date.now() + 30_000,
                        ),
                      }
                    : item,
                ),
              );
            }
          } finally {
            await lease.release().catch(onError);
          }
        },
      );
    } catch (error) {
      if (!signal.aborted) onError(error);
    } finally {
      running = false;
      if (!signal.aborted) timer = setTimeout(tick, 30_000);
    }
  }

  const unsubscribe = subscribeSocialActions((event) => {
    if (!("listId" in event) || accountId() !== owner) return;
    void updateSmartLists(owner, (rules) =>
      rules.map((rule) =>
        rule.enabled && rule.sourceIds.includes(event.listId)
          ? { ...rule, nextRunAt: Date.now() }
          : rule,
      ),
    ).catch(onError);
  });

  function stop() {
    controller.abort();
    clearTimeout(timer);
    unsubscribe();
  }

  void tick();
  return stop;
}
