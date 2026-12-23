import type { ComponentProps } from "react";
import { DropdownMenuContent } from "@/components/ui/dropdown-menu";

export function SolidQueryMenuContent(
  props: ComponentProps<typeof DropdownMenuContent>,
) {
  return <DropdownMenuContent {...props} surface="solid" />;
}
