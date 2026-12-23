import { useState, type ComponentType } from "react";

type AvatarIcon = ComponentType<{
  className?: string;
}>;

type AvatarDensity = "default" | "compact";

type AvatarProps = {
  src?: string | null;
  Icon: AvatarIcon;
  density?: AvatarDensity;
  validateImage: (src: unknown) => boolean;
};

function AvatarFallback({
  Icon,
  density,
}: {
  Icon: AvatarIcon;
  density: AvatarDensity;
}) {
  return (
    <span
      aria-hidden="true"
      data-list-avatar="fallback"
      className={
        density === "compact"
          ? "inline-grid size-4 shrink-0 place-items-center rounded bg-violet-500/15 text-violet-400"
          : "inline-grid size-6 shrink-0 place-items-center overflow-hidden rounded-md bg-muted"
      }
    >
      <Icon
        className={
          density === "compact" ? "size-3" : "size-3.5 text-muted-foreground"
        }
      />
    </span>
  );
}

function AvatarImage({
  src,
  Icon,
  density,
}: {
  src: string;
  Icon: AvatarIcon;
  density: AvatarDensity;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return <AvatarFallback Icon={Icon} density={density} />;
  }

  return (
    <img
      data-list-avatar="image"
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className={
        density === "compact"
          ? "inline-block size-4 shrink-0 rounded object-cover"
          : "inline-block size-6 shrink-0 rounded-md object-cover"
      }
      onError={() => setFailed(true)}
    />
  );
}

export function QueryListAvatar({
  src,
  Icon,
  density = "default",
  validateImage,
}: AvatarProps) {
  if (!src || !validateImage(src)) {
    return <AvatarFallback Icon={Icon} density={density} />;
  }

  return <AvatarImage key={src} src={src} Icon={Icon} density={density} />;
}
