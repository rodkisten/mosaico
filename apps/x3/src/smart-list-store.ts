import type { SmartListRule } from "./smart-list-plan";

export interface SmartListSchedule extends SmartListRule {
  id: string;
  enabled: boolean;
  intervalMs: number;
  nextRunAt: number;
  allowRemovals: boolean;
}

function storageKey(owner: string) {
  if (!/^\d+$/.test(owner)) throw Error("Conta inválida");
  return "x3:smart-lists:v1:" + owner;
}

function validateRule(rule: SmartListSchedule) {
  const ids = [rule.targetId, ...rule.sourceIds];
  if (
    !rule.id ||
    !rule.sourceIds.length ||
    rule.sourceIds.includes(rule.targetId) ||
    !ids.every((id) => /^\d+$/.test(id)) ||
    !Number.isSafeInteger(rule.intervalMs) ||
    rule.intervalMs < 60_000 ||
    !Number.isFinite(rule.nextRunAt) ||
    typeof rule.enabled !== "boolean" ||
    typeof rule.allowRemovals !== "boolean"
  ) {
    throw Error("Regra inválida");
  }
}

export function readSmartLists(owner: string): SmartListSchedule[] {
  const raw = localStorage.getItem(storageKey(owner));
  if (!raw) return [];
  const rules: SmartListSchedule[] = JSON.parse(raw);
  if (!Array.isArray(rules)) throw Error("Regras inválidas");
  rules.forEach(validateRule);
  return rules;
}

export async function updateSmartLists(
  owner: string,
  update: (rules: SmartListSchedule[]) => SmartListSchedule[],
) {
  if (!navigator.locks) throw Error("Persistência exclusiva indisponível");
  return navigator.locks.request("x3-smart-list-store:" + owner, () => {
    const previous = readSmartLists(owner);
    const rules = update(previous);
    rules.forEach(validateRule);
    const targets = new Set(rules.map((rule) => rule.targetId));
    if (targets.size !== rules.length) throw Error("Destino duplicado");
    if (rules.some((rule) => rule.sourceIds.some((id) => targets.has(id)))) {
      throw Error("Listas master não podem ser origens nesta versão");
    }
    if (new Set(rules.map((rule) => rule.id)).size !== rules.length) {
      throw Error("Regra duplicada");
    }
    for (const rule of previous) {
      if (!rules.some((item) => item.id === rule.id)) {
        if (rule.enabled) throw Error("Pause a regra antes de excluir");
        localStorage.setItem(
          "x3:smart-list-delete:" + owner + ":" + rule.id,
          "1",
        );
      }
    }
    localStorage.setItem(storageKey(owner), JSON.stringify(rules));
    return rules;
  });
}
