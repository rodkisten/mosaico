import {
  Star,
  Hash,
  AtSign,
  UserRound,
  Reply,
  Check,
  Filter,
} from "lucide-react";
import { toggleFavoriteTerm, useFavoriteTerms } from "./search-favorite-terms";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
} from "@/components/ui/dropdown-menu";
import { ListAvatar } from "./search-list-avatar";
import type { List } from "./search-list-catalog";
import { QueryTokenPill as SharedQueryTokenPill } from "../../../packages/shared-ui/src/query/query-token-pill";
import type { ComponentProps } from "react";

const ui = {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
  Star,
  Hash,
  AtSign,
  UserRound,
  Reply,
  Check,
  Filter,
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
