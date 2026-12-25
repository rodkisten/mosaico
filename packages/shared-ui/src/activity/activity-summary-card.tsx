import { cva } from "class-variance-authority";
import { ActivityIndicators } from "./activity-indicators";
import { summarizeActivity } from "./activity-summary";
import type { ActivitySnapshot } from "./activity-cache";

const summaryVariants = cva(
  "grid min-w-0 gap-2 rounded-xl border border-current/10 bg-current/5 p-3",
  {
    variants: {
      density: {
        compact: "text-xs",
        default: "text-sm",
      },
    },
    defaultVariants: { density: "default" },
  },
);

export function ActivitySummaryCard({
  authors,
  snapshots,
  loading,
  failed,
  density = "default",
}: {
  authors: readonly (string | undefined)[];
  snapshots?: Readonly<Record<string, ActivitySnapshot>>;
  loading: boolean;
  failed: boolean;
  density?: "compact" | "default";
}) {
  const summary = summarizeActivity(authors, snapshots);

  return (
    <section
      aria-label="Resumo da atividade dos autores"
      className={summaryVariants({ density })}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>Atividade dos membros</strong>
        <span className="tabular-nums opacity-70">
          {summary.observed}/{summary.authors} autores
        </span>
      </div>

      {summary.counts ? (
        <ActivityIndicators counts={summary.counts} density={density} />
      ) : (
        <span className="opacity-70">
          {loading ? "Consultando atividade…" : "Atividade indisponível"}
        </span>
      )}

      <progress
        className="h-1.5 w-full accent-current"
        max={Math.max(1, summary.authors)}
        value={summary.observed}
        aria-label="Cobertura dos autores identificados"
      />

      <small className="opacity-70">
        {summary.complete
          ? "Todos os autores identificados consultados."
          : "Cobertura parcial."}
        {summary.unidentified > 0 && ` ${summary.unidentified} sem identidade.`}
        {summary.missing > 0 && ` ${summary.missing} sem resposta.`}
        {failed && " Última consulta falhou."}
        {loading && " Atualizando…"}
      </small>

      <small className="opacity-60">
        Smart Capture · Estados de entrega podem se sobrepor.
      </small>
    </section>
  );
}
