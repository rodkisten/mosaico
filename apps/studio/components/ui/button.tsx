import {
  Button as UaiButton,
  buttonVariants as uaiButtonVariants,
} from "@rodkisten/uai-ui/components/button";
import type { ComponentProps } from "react";
import { cn } from "cn";

type ButtonProps = ComponentProps<typeof UaiButton>;

const studioRadius = "rounded-[var(--uai-button-radius,var(--radius-2xl))]";

function buttonVariants(props: Parameters<typeof uaiButtonVariants>[0] = {}) {
  return cn(uaiButtonVariants(props), studioRadius, props?.className);
}

function Button({ className, ...props }: ButtonProps) {
  return <UaiButton {...props} className={cn(studioRadius, className)} />;
}

export { Button, buttonVariants };
