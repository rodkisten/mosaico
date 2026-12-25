import type { ActivityCounts } from "./activity-response";

export const activityFilters = [
  ["all", "Todos os autores"],
  ["captured", "Com capturas"],
  ["saved", "Salvos"],
  ["sent", "Enviados ao Relay"],
  ["pending", "Com pendências"],
  ["failed", "Com falhas"],
  ["uncertain", "Entregas incertas"],
  ["empty", "Sem capturas"],
  ["unknown", "Atividade desconhecida"],
] as const;

export type ActivityFilter = (typeof activityFilters)[number][0];

export function normalizeActivityFilter(value: unknown): ActivityFilter {
  return activityFilters.find(([key]) => key === value)?.[0] ?? "all";
}

export function matchesActivity(
  filter: ActivityFilter,
  counts?: ActivityCounts,
): boolean {
  if (filter === "all") return true;
  if (filter === "unknown") return counts === undefined;
  if (!counts) return false;
  if (filter === "empty") return counts.captured === 0;
  return (counts[filter] ?? 0) > 0;
}
