import { useState } from "react";
import { validListImage } from "./list-image";
import type { List, Member } from "./list-cache";

export function ListCard({
  list,
  members,
  verified,
  synced,
  disabled,
  onOpen,
}: {
  list: List;
  members: Member[];
  verified: boolean;
  synced: boolean;
  disabled: boolean;
  onOpen: () => void;
}) {
  const [failedImage, setFailedImage] = useState("");
  const artwork =
    validListImage(list.image) && list.image !== failedImage
      ? list.image
      : undefined;

  const avatars = members
    .filter((m) => m.avatar?.startsWith("https://pbs.twimg.com/"))
    .slice(0, 4);

  return (
    <button
      disabled={disabled}
      onClick={onOpen}
      className="x3-card-action group"
    >
      <div className="flex w-full items-center gap-3">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[#1d9bf0]/10 text-lg text-[#1d9bf0]">
          {artwork ? (
            <img
              src={artwork}
              alt=""
              loading="lazy"
              onError={() => setFailedImage(artwork)}
              className="size-full rounded-xl object-cover"
            />
          ) : (
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="4" y="3" width="16" height="18" rx="4" />
              <path d="M8 8h8M8 12h8M8 16h5" />
            </svg>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <strong className="block truncate">
            {list.name || "Lista " + list.id}
          </strong>
          <small>
            {list.memberCount !== undefined
              ? `${list.memberCount} membros no X`
              : synced
                ? `${members.length} membros sincronizados`
                : `${members.length} membros locais`}
          </small>
        </div>

        <span
          aria-hidden="true"
          className="text-xl opacity-40 transition-transform group-hover:translate-x-1"
        >
          ›
        </span>
      </div>

      <div className="flex w-full flex-wrap items-center gap-2">
        {avatars.length > 0 && (
          <div className="flex -space-x-2">
            {avatars.map((m) => (
              <img
                key={m.userId || m.handle}
                src={m.avatar}
                alt=""
                loading="lazy"
                className="size-7 rounded-full border-2 border-[#536471] object-cover"
              />
            ))}
          </div>
        )}

        <span
          className={
            "rounded-full px-2.5 py-1 text-[10px] " +
            (verified
              ? "bg-emerald-500/10 text-emerald-500"
              : "bg-current/5")
          }
        >
          {verified || list.ownership === "owned"
            ? "✓ Minha lista"
            : list.followed === true
              ? "Seguindo"
              : list.ownership === "external"
                ? "Lista externa"
                : "Identificação pendente"}
        </span>

        <span className="rounded-full bg-current/5 px-2.5 py-1 text-[10px]">
          {synced
            ? "● Membros sincronizados"
            : members.length
              ? `${members.length} membros em cache`
              : "Membros não capturados"}
        </span>
      </div>
    </button>
  );
}

export function ListSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="x3-card animate-pulse motion-reduce:animate-none"
    >
      <div className="flex items-center gap-3">
        <div className="size-11 rounded-xl bg-current/10" />
        <div className="flex flex-1 flex-col gap-2">
          <div className="h-3 w-2/3 rounded-full bg-current/10" />
          <div className="h-2 w-1/3 rounded-full bg-current/5" />
        </div>
      </div>
      <div className="flex gap-2">
        <div className="h-5 w-20 rounded-full bg-current/5" />
        <div className="h-5 w-16 rounded-full bg-current/5" />
      </div>
    </div>
  );
}
