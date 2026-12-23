import { useState } from "react";
import { Hash } from "lucide-react";
import type { List } from "./list-cache";
import { validListImage } from "./list-image";

function ListAvatarFallback() {
  return (
    <span
      aria-hidden="true"
      data-list-avatar="fallback"
      className="inline-grid size-4 shrink-0 place-items-center rounded bg-violet-500/15 text-violet-400"
    >
      <Hash className="size-3" />
    </span>
  );
}

function ListAvatarImage({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return <ListAvatarFallback />;
  }

  return (
    <img
      data-list-avatar="image"
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className="inline-block size-4 shrink-0 rounded object-cover"
      onError={() => setFailed(true)}
    />
  );
}

export function QueryListAvatar({ list }: { list?: List }) {
  const image = list?.image;

  if (!validListImage(image)) {
    return <ListAvatarFallback />;
  }

  return <ListAvatarImage key={image} src={image} />;
}
