import type { ComponentProps } from "react";
import { DropdownMenuSubContent } from "@/components/ui/dropdown-menu";

export function SolidQuerySubContent(
  props: ComponentProps<typeof DropdownMenuSubContent>,
) {
  return <DropdownMenuSubContent {...props} surface="solid" />;
}
