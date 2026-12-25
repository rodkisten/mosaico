import { useState, type ComponentType } from "react";

import { cva } from "class-variance-authority";

const authorAvatarVariants = cva(
  "relative grid shrink-0 place-items-center overflow-hidden rounded-full bg-muted",
  {
    variants: {
      density: {
        compact: "size-4",
        default: "size-6",
      },
    },
    defaultVariants: {
      density: "default",
    },
  },
);

type AuthorAvatarProps = {
  src?: string;
  density?: "compact" | "default";
  Icon: ComponentType<{ className?: string }>;
};

export function AuthorAvatar({
  src,
  density = "default",
  Icon,
}: AuthorAvatarProps) {
  const [failed, setFailed] = useState<string>();
  const visible = Boolean(src && failed !== src);

  return (
    <span className={authorAvatarVariants({ density })}>
      <Icon className="size-3 text-muted-foreground" />
      {visible && (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="absolute inset-0 size-full object-cover"
          onError={() => setFailed(src)}
        />
      )}
    </span>
  );
}
