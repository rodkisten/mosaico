import { ListAvatar } from "./search-list-avatar";
import type { List } from "./search-list-catalog";
import { Check, ChevronRight } from "lucide-react";
import { useState } from "react";

export function ListCard({
  list,
  active,
  onSelect,
}: {
  list: List;
  active: boolean;
  onSelect: () => void;
}) {
  const [failed, setFailed] = useState<string>();
  const image = list.image_url || list.avatarUrl || list.avatar_url;
  const ambient = image?.startsWith("https://") && failed !== image;
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onSelect}
      className={`relative isolate flex min-w-0 flex-col gap-3 overflow-hidden rounded-2xl border bg-zinc-900 p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-orange-400 ${active ? "border-orange-400" : "border-white/10 hover:border-white/30"}`}
    >
      {ambient && (
        <img
          src={image}
          alt=""
          aria-hidden="true"
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(image)}
          className="pointer-events-none absolute -inset-8 -z-20 h-[calc(100%+4rem)] w-[calc(100%+4rem)] scale-110 object-cover opacity-70 blur-2xl saturate-150"
        />
      )}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-br from-black/10 via-zinc-950/40 to-zinc-950/90"
      />
      <span className="flex w-full items-center justify-between">
        <span className="[&>span]:size-12 [&>span]:rounded-xl">
          <ListAvatar list={list} />
        </span>
        {active ? (
          <Check className="size-4 text-orange-400" />
        ) : (
          <ChevronRight className="size-4 text-zinc-400" />
        )}
      </span>
      <span className="w-full min-w-0">
        <span className="block truncate font-semibold text-white">
          {list.name}
        </span>
        <span className="block text-xs text-white/75">
          {list.member_count} membros
        </span>
      </span>
    </button>
  );
}
