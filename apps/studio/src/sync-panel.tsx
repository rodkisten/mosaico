import { useEffect, useState } from "react";
import { ResumeOperationButton } from "./resume-operation-button";

export type Sync = {
  id: string;
  status: string;
  detail?: string;
  error?: string;
  list_name?: string;
  page_count?: number;
  completed_count?: number;
  failed_count?: number;
  attempts?: number;
  provider?: "x3" | "prisma" | null;
  payload?: string;
  retry_at?: number | null;
  cooldown_until?: number | null;
};

function totalMembers(payload?: string): number | undefined {
  try {
    const value = JSON.parse(payload ?? "null");
    return Array.isArray(value?.userIds)
      ? new Set(value.userIds).size
      : undefined;
  } catch {
    return undefined;
  }
}

const labels: Record<string, string> = {
  pending: "Pendente",
  running: "Em execução",
  complete: "Concluída",
  failed: "Falhou",
};

function providerLabel(provider: Sync["provider"]) {
  if (provider === "prisma") return "Prisma";
  if (provider === "x3") return "X3";
  return "Aguardando";
}

function progressDetail(item: Sync, total?: number) {
  if (item.page_count !== undefined) return item.page_count + " páginas";
  const complete = item.completed_count ?? 0;
  const failed = item.failed_count ?? 0;
  const pending =
    total === undefined ? "—" : Math.max(0, total - complete - failed);
  return [
    complete + " concluídos",
    failed + " falhas",
    pending + " pendentes",
    (item.attempts ?? 0) + " tentativas",
  ].join(" · ");
}

function canResume(item: Sync, operations: Sync[]) {
  return (
    item.status === "failed" &&
    operations.some((operation) => operation.id === item.id)
  );
}
function hasProgress(total: number | undefined): total is number {
  return total !== undefined && total > 0;
}
export function SyncPanel({
  refreshes,
  operations,
  onResume,
}: {
  refreshes: Sync[];
  operations: Sync[];
  onResume: () => Promise<void>;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 10000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="space-y-3 rounded-3xl border border-white/10 bg-zinc-900 p-4">
      <h2 className="font-semibold">Fila de operações</h2>
      {[...refreshes, ...operations].map((item) => {
        const total = totalMembers(item.payload);
        const complete = item.completed_count ?? 0;
        const retry = Math.max(item.retry_at ?? 0, item.cooldown_until ?? 0);
        const cooling = item.status === "pending" && retry > now;
        const resumable = canResume(item, operations);
        const diagnostic = item.detail || item.error;
        return (
          <div
            key={item.id}
            className="space-y-2 border-b border-white/5 pb-3 last:border-0"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>{item.list_name ?? "Operação de membros"}</span>
              <span className="rounded-full bg-zinc-800 px-2 py-1 text-xs">
                {cooling
                  ? "Aguardando limite do X"
                  : (labels[item.status] ?? item.status)}
              </span>
            </div>
            {item.page_count === undefined && (
              <p className="text-xs text-zinc-400">
                Provider: {providerLabel(item.provider)}
              </p>
            )}
            {hasProgress(total) && (
              <progress
                aria-label="Membros concluídos"
                value={Math.min(complete, total)}
                max={total}
                className="h-2 w-full accent-orange-500"
              />
            )}
            <p className="text-xs text-zinc-400">
              {progressDetail(item, total)}
            </p>
            {cooling && (
              <p className="text-xs text-orange-300">
                Retomada após {new Date(retry).toLocaleString("pt-BR")}
              </p>
            )}
            {resumable && (
              <ResumeOperationButton id={item.id} onResume={onResume} />
            )}
            {diagnostic && (
              <p className="text-xs text-zinc-400">{diagnostic}</p>
            )}
          </div>
        );
      })}
      {!refreshes.length && !operations.length && (
        <p className="text-sm text-zinc-400">
          Nenhuma sincronização registrada.
        </p>
      )}
    </div>
  );
}
