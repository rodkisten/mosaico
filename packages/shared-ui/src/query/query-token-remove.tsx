import type { KeyboardEvent } from "react";

type Props = {
  label: string;
  density?: "default" | "compact";
  onRemove: () => void;
};

function isRemovalKey(event: KeyboardEvent<HTMLButtonElement>) {
  return (
    (event.key === "Backspace" || event.key === "Delete") &&
    !event.nativeEvent.isComposing &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey
  );
}

export function QueryTokenRemove({
  label,
  density = "default",
  onRemove,
}: Props) {
  return (
    <button
      type="button"
      aria-label={"Remover " + label}
      title={"Remover " + label}
      className={
        density === "compact"
          ? "grid size-5 shrink-0 place-items-center rounded opacity-70 hover:bg-muted hover:opacity-100"
          : "grid size-6 shrink-0 place-items-center rounded hover:bg-background"
      }
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onRemove();
      }}
      onKeyDown={(event) => {
        if (!isRemovalKey(event)) return;

        event.preventDefault();
        event.stopPropagation();
        onRemove();
      }}
    >
      ×
    </button>
  );
}
