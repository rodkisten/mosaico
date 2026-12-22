"use client";
import { UserRound } from "lucide-react";
export function AuthorAvatar({ avatar }: { avatar: string | undefined }) {
  return (
    <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-muted">
      {avatar ? (
        <img
          src={avatar}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="size-full object-cover"
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
        />
      ) : (
        <UserRound className="size-4 text-muted-foreground" />
      )}
    </span>
  );
}
