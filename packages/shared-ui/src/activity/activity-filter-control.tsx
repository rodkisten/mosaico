import { cva } from "class-variance-authority";
import {
  activityFilters,
  normalizeActivityFilter,
  type ActivityFilter,
} from "./activity-filter";

const selectVariants = cva(
  "min-w-0 max-w-full rounded-lg border border-current/15 bg-transparent px-3 py-2 text-base outline-none focus-visible:ring-2 focus-visible:ring-current/30 disabled:opacity-50",
  {
    variants: {
      density: {
        compact: "w-full",
        default: "w-full sm:w-auto",
      },
    },
    defaultVariants: { density: "default" },
  },
);

export function ActivityFilterControl({
  value,
  onChange,
  total,
  visible,
  density = "default",
  disabled = false,
}: {
  value: ActivityFilter;
  onChange: (value: ActivityFilter) => void;
  total: number;
  visible: number;
  density?: "compact" | "default";
  disabled?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <select
        aria-label="Filtrar atividade dos autores"
        className={selectVariants({ density })}
        value={value}
        disabled={disabled}
        onChange={(event) =>
          onChange(normalizeActivityFilter(event.target.value))
        }
      >
        {activityFilters.map(([key, label]) => (
          <option key={key} value={key} disabled={key === "saved"}>
            {key === "saved" ? `${label} (N/D)` : label}
          </option>
        ))}
      </select>
      <small role="status" className="text-xs tabular-nums opacity-70">
        {visible} de {total} autores
      </small>
    </div>
  );
}
