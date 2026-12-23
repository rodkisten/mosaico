import { List as ListIcon } from "lucide-react";
import type { List } from "./search-list-catalog";
import { QueryListAvatar } from "../../../packages/shared-ui/src/query/query-list-avatar";
import {
  resolveStudioListImage,
  validStudioListImage,
} from "./search-list-image";

export function ListAvatar({ list }: { list?: List }) {
  return (
    <QueryListAvatar
      src={resolveStudioListImage(list)}
      Icon={ListIcon}
      density="default"
      validateImage={validStudioListImage}
    />
  );
}
