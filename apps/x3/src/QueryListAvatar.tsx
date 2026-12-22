import { useState } from "react";
import { Hash } from "lucide-react";
import type { List } from "./list-cache";
import { validListImage } from "./list-image";

export function QueryListAvatar({ list }: { list?: List }) {
  const [failedImage, setFailedImage] = useState<string>();

  const image = list?.image;

  if (!image || !validListImage(image) || failedImage === image) {
    return (
      <span className="grid size-4 shrink-0 place-items-center rounded bg-violet-500/15 text-violet-400">
        <Hash className="size-3" />
      </span>
    );
  }

  return (
    <img
      src={image}
      alt=""
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className="size-4 shrink-0 rounded object-cover"
      onError={() => setFailedImage(image)}
    />
  );
}
