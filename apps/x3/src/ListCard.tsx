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
      className="xthree:group xthree:flex xthree:w-full xthree:flex-col xthree:gap-3 xthree:rounded-2xl xthree:border xthree:border-current/10 xthree:p-4 xthree:text-left xthree:transition-all xthree:duration-200 xthree:hover:bg-current/5 xthree:active:scale-[0.98] xthree:disabled:opacity-50 xthree:motion-reduce:transition-none"
    >
      <div className="xthree:flex xthree:w-full xthree:items-center xthree:gap-3">
        <div className="xthree:flex xthree:size-11 xthree:shrink-0 xthree:items-center xthree:justify-center xthree:rounded-xl xthree:bg-[#1d9bf0]/10 xthree:text-lg xthree:text-[#1d9bf0]">
          {artwork ? (
            <img
              src={artwork}
              alt=""
              loading="lazy"
              onError={() => setFailedImage(artwork)}
              className="xthree:size-full xthree:rounded-xl xthree:object-cover"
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

        <div className="xthree:min-w-0 xthree:flex-1">
          <strong className="xthree:block xthree:truncate">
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
          className="xthree:text-xl xthree:opacity-40 xthree:transition-transform xthree:group-hover:translate-x-1"
        >
          ›
        </span>
      </div>

      <div className="xthree:flex xthree:w-full xthree:flex-wrap xthree:items-center xthree:gap-2">
        {avatars.length > 0 && (
          <div className="xthree:flex xthree:-space-x-2">
            {avatars.map((m) => (
              <img
                key={m.userId || m.handle}
                src={m.avatar}
                alt=""
                loading="lazy"
                className="xthree:size-7 xthree:rounded-full xthree:border-2 xthree:border-[#536471] xthree:object-cover"
              />
            ))}
          </div>
        )}

        <span
          className={
            "xthree:rounded-full xthree:px-2.5 xthree:py-1 xthree:text-[10px] " +
            (verified
              ? "xthree:bg-emerald-500/10 xthree:text-emerald-500"
              : "xthree:bg-current/5")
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

        <span className="xthree:rounded-full xthree:bg-current/5 xthree:px-2.5 xthree:py-1 xthree:text-[10px]">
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
      className="xthree:flex xthree:animate-pulse xthree:flex-col xthree:gap-3 xthree:rounded-2xl xthree:border xthree:border-current/10 xthree:p-4 xthree:motion-reduce:animate-none"
    >
      <div className="xthree:flex xthree:items-center xthree:gap-3">
        <div className="xthree:size-11 xthree:rounded-xl xthree:bg-current/10" />
        <div className="xthree:flex xthree:flex-1 xthree:flex-col xthree:gap-2">
          <div className="xthree:h-3 xthree:w-2/3 xthree:rounded-full xthree:bg-current/10" />
          <div className="xthree:h-2 xthree:w-1/3 xthree:rounded-full xthree:bg-current/5" />
        </div>
      </div>
      <div className="xthree:flex xthree:gap-2">
        <div className="xthree:h-5 xthree:w-20 xthree:rounded-full xthree:bg-current/5" />
        <div className="xthree:h-5 xthree:w-16 xthree:rounded-full xthree:bg-current/5" />
      </div>
    </div>
  );
}
