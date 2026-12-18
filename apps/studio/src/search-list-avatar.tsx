import { useState } from "react";
import { List as ListIcon } from "lucide-react";
import type { List } from "./search-list-catalog";

export function ListAvatar({ list }: { list?: List }) {
  const [failed, setFailed] = useState("");
  const url = list?.image_url || list?.avatarUrl || list?.avatar_url;
  return (
    <span className="inline-grid size-6 shrink-0 place-items-center overflow-hidden rounded-md bg-muted">
      {typeof url === "string" &&
      url.startsWith("https://") &&
      failed !== url ? (
        <img
          src={url}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          className="size-full object-cover"
          onError={() => setFailed(url)}
        />
      ) : (
        <ListIcon className="size-3.5 text-muted-foreground" />
      )}
    </span>
  );
}
