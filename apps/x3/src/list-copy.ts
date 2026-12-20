export interface CopyProgress {
  total: number;
  done: number;
  skipped: number;
  attempted?: string;
}

interface CopyOptions {
  sourceId: string;
  targetId: string;
  chosen: readonly string[];
  sourceMembers: readonly (string | undefined)[];
  guard: () => void;
  cancelled: () => boolean;
  loadOwned: () => Promise<readonly string[]>;
  loadExisting: () => Promise<readonly (string | undefined)[]>;
  add: (id: string) => Promise<void>;
  checkpoint: (remaining: string[]) => Promise<void>;
  report: (progress: CopyProgress) => void;
  phase: (status: string) => void;
}

export async function runListCopy(options: CopyOptions) {
  const queue = [...new Set(options.chosen)];
  const allowed = new Set(options.sourceMembers);
  const progress: CopyProgress = { total: queue.length, done: 0, skipped: 0 };
  const report = () => options.report({ ...progress });
  report();

  if (!options.targetId || options.sourceId === options.targetId)
    throw Error("Destino inválido");
  if (
    !queue.length ||
    queue.some((id) => !/^\d+$/.test(id) || !allowed.has(id))
  )
    throw Error(
      "Seleção desatualizada. Limpe e selecione novamente os membros.",
    );

  options.guard();
  options.phase("Confirmando destino…");
  const owned = await options.loadOwned();
  options.guard();
  if (!owned.includes(options.targetId)) throw Error("Destino não confirmado");

  if (options.cancelled()) return { ...progress, cancelled: true };
  options.phase("Verificando membros existentes…");
  const present = new Set(await options.loadExisting());
  options.guard();

  let remaining = [...queue];
  for (const id of queue) {
    if (options.cancelled()) break;
    options.guard();
    if (present.has(id)) {
      progress.skipped++;
    } else {
      options.phase(
        "Copiando " +
          (progress.done + progress.skipped + 1) +
          "/" +
          queue.length,
      );
      progress.attempted = id;
      report();
      await options.add(id);
      progress.attempted = undefined;
      present.add(id);
      progress.done++;
    }
    report();
    options.guard();
    const next = remaining.filter((value) => value !== id);
    await options.checkpoint(next);
    options.guard();
    remaining = next;
  }

  return {
    ...progress,
    cancelled: remaining.length > 0 && options.cancelled(),
  };
}
