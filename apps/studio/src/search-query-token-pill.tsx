import { SolidQuerySubContent } from "./solid-query-sub-content";
import { SolidQueryMenuContent } from "./solid-query-menu-content";
import {
  Star,
  Hash,
  AtSign,
  UserRound,
  Reply,
  Check,
  Filter,
  CirclePlus,
  CircleMinus,
  Smartphone,
  Globe,
  ListFilter,
  Pencil,
  Copy,
  Trash2,
} from "lucide-react";
import { toggleFavoriteTerm, useFavoriteTerms } from "./search-favorite-terms";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { ListAvatar } from "./search-list-avatar";
import type { List } from "./search-list-catalog";
import { QueryTokenPill as SharedQueryTokenPill } from "../../../packages/shared-ui/src/query/query-token-pill";
import type { ComponentProps } from "react";

const ui = {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent: SolidQueryMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent: SolidQuerySubContent,
  Star,
  Hash,
  AtSign,
  UserRound,
  Reply,
  Check,
  Filter,
  CirclePlus,
  CircleMinus,
  Smartphone,
  Globe,
  ListFilter,
  Pencil,
  Copy,
  Trash2,
  ListAvatar,
};

export function QueryTokenPill(
  props: Omit<
    ComponentProps<typeof SharedQueryTokenPill<List>>,
    "ui" | "favorites" | "toggleFavoriteTerm"
  >,
) {
  const favorites = useFavoriteTerms();
  return (
    <SharedQueryTokenPill
      {...props}
      ui={ui}
      favorites={favorites}
      toggleFavoriteTerm={toggleFavoriteTerm}
    />
  );
}
