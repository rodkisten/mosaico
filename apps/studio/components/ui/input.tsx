import { Input as UaiInput } from "@rodkisten/uai-ui/components/input";
import type { ComponentProps } from "react";
import { cn } from "cn";

type InputProps = ComponentProps<typeof UaiInput>;

function Input({ className, ...props }: InputProps) {
  return (
    <UaiInput
      {...props}
      className={cn(
        "rounded-[var(--uai-input-radius,var(--radius-2xl))]",
        "border-[color:var(--uai-input-border,transparent)]",
        "bg-input/50",
        "dark:bg-input/50",
        "focus-visible:border-ring",
        className,
      )}
    />
  );
}

export { Input };
