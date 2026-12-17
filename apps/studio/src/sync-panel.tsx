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
};

export function SyncPanel({
  refreshes,
  operations,
}: {
  refreshes: Sync[];
  operations: Sync[];
}) {
  return (
    <div className="rounded-3xl border border-white/10 bg-zinc-900 p-4 space-y-3">
      <h2 className="font-semibold">Sincronização X3</h2>
      {[...refreshes, ...operations].map((item) => (
        <div
          key={item.id}
          className="border-b border-white/5 pb-3 last:border-0"
        >
          <div className="flex justify-between gap-2 text-sm">
            <span>{item.list_name ?? "Operação de membros"}</span>
            <span className="rounded-full bg-zinc-800 px-2 py-1 text-xs">
              {item.status}
            </span>
          </div>
          <p className="text-xs text-zinc-400">
            {item.page_count !== undefined
              ? item.page_count + " páginas"
              : (item.completed_count ?? 0) +
                " concluídos · " +
                (item.failed_count ?? 0) +
                " falhas · " +
                (item.attempts ?? 0) +
                " tentativas"}
          </p>
          {(item.detail || item.error) && (
            <p className="text-xs text-red-400">{item.detail || item.error}</p>
          )}
        </div>
      ))}
      {!refreshes.length && !operations.length && (
        <p className="text-sm text-zinc-400">
          Nenhuma sincronização registrada.
        </p>
      )}
    </div>
  );
}
