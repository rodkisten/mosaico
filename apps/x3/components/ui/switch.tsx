import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { cn } from "cn";

function Switch({
  className,
  size = "default",
  ...props
}: SwitchPrimitive.Root.Props & {
  size?: "sm" | "default";
}) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      data-size={size}
      className={cn(
        "xthree:relative xthree:inline-flex xthree:shrink-0",
        "xthree:items-center xthree:rounded-full",
        "xthree:border-0 xthree:p-[2px]",
        "xthree:cursor-pointer xthree:transition-colors",
        "xthree:outline-none xthree:touch-manipulation",
        "xthree:focus-visible:ring-2",
        "xthree:focus-visible:ring-sky-500",
        "xthree:data-disabled:opacity-50",
        "xthree:data-disabled:cursor-not-allowed",
        "xthree:data-checked:bg-sky-500",
        "xthree:data-unchecked:bg-zinc-500/60",
        size === "sm"
          ? "xthree:h-[16px] xthree:w-[28px]"
          : "xthree:h-[20px] xthree:w-[36px]",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          "xthree:pointer-events-none xthree:block",
          "xthree:shrink-0 xthree:rounded-full",
          "xthree:bg-white xthree:shadow-sm",
          "xthree:transition-transform",
          "xthree:data-unchecked:translate-x-0",
          size === "sm"
            ? "xthree:size-[12px] xthree:data-checked:translate-x-[12px]"
            : "xthree:size-[16px] xthree:data-checked:translate-x-[16px]",
        )}
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
