import { cva } from "class-variance-authority";
import type { ActivityCounts } from "./activity-response";

const variants = cva(
  "inline-flex min-w-0 items-center gap-1 rounded-md bg-current/5 px-1.5 py-0.5 tabular-nums",
  {
    variants: {
      tone: {
        neutral: "opacity-75",
        success: "text-emerald-500",
        warning: "text-amber-500",
        danger: "text-red-500",
      },
      density: {
        compact: "text-[10px]",
        default: "text-xs",
      },
    },
    defaultVariants: {
      tone: "neutral",
      density: "default",
    },
  },
);

type Indicator = {
  label: string;
  value: number | null;
  tone: "neutral" | "success" | "warning" | "danger";
};

function indicators(counts: ActivityCounts): Indicator[] {
  return [
    {
      label: "Capturados",
      value: counts.captured,
      tone: "neutral",
    },
    {
      label: "Salvos",
      value: counts.saved,
      tone: "neutral",
    },
    {
      label: "Enviados",
      value: counts.sent,
      tone: "success",
    },
    {
      label: "Pendentes",
      value: counts.pending,
      tone: "warning",
    },
    {
      label: "Falhas",
      value: counts.failed,
      tone: "danger",
    },
    {
      label: "Incertos",
      value: counts.uncertain,
      tone: "neutral",
    },
  ];
}

export function ActivityIndicators({
  counts,
  density = "default",
}: {
  counts: ActivityCounts;
  density?: "compact" | "default";
}) {
  return (
    <div
      role="group"
      aria-label="Atividade Smart Capture"
      className="flex min-w-0 flex-wrap items-center gap-1"
    >
      {indicators(counts).map(({ label, value, tone }) => (
        <span
          key={label}
          className={variants({ tone, density })}
          title={
            value === null
              ? label + ": informação indisponível"
              : label + ": " + value
          }
        >
          {label}
          <strong>{value ?? "N/D"}</strong>
        </span>
      ))}
    </div>
  );
}
