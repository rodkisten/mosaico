import { Hash } from "lucide-react";
import type { List } from "./list-cache";
import { validListImage } from "./list-image";
import { QueryListAvatar as SharedQueryListAvatar } from "../../../packages/shared-ui/src/query/query-list-avatar";

export function QueryListAvatar({ list }: { list?: List }) {
  return (
    <SharedQueryListAvatar
      src={list?.image}
      Icon={Hash}
      density="compact"
      validateImage={validListImage}
    />
  );
}
