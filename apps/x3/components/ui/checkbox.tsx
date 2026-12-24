import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox";
import { cn } from "cn";
import { CheckIcon, MinusIcon } from "lucide-react";

function Checkbox({ className, ...props }: CheckboxPrimitive.Root.Props) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        "xthree:relative xthree:inline-flex xthree:size-[18px]",
        "xthree:shrink-0 xthree:items-center",
        "xthree:justify-center xthree:rounded-[5px]",
        "xthree:border xthree:border-current/30",
        "xthree:bg-transparent xthree:p-0",
        "xthree:cursor-pointer xthree:outline-none",
        "xthree:transition-colors xthree:touch-manipulation",
        "xthree:focus-visible:ring-2",
        "xthree:focus-visible:ring-sky-500",
        "xthree:data-disabled:opacity-50",
        "xthree:data-disabled:cursor-not-allowed",
        "xthree:data-checked:border-sky-500",
        "xthree:data-checked:bg-sky-500",
        "xthree:data-checked:text-white",
        "xthree:data-indeterminate:border-sky-500",
        "xthree:data-indeterminate:bg-sky-500",
        "xthree:data-indeterminate:text-white",
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className={cn(
          "xthree:group/indicator xthree:grid",
          "xthree:place-items-center xthree:text-current",
        )}
      >
        <CheckIcon className="xthree:size-[14px] xthree:group-data-indeterminate/indicator:hidden" />
        <MinusIcon className="xthree:hidden xthree:size-[14px] xthree:group-data-indeterminate/indicator:block" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export { Checkbox };
