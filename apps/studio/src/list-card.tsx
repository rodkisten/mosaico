import { ListAvatar } from "./search-list-avatar";
import type { List } from "./search-list-catalog";
import { Check, ChevronRight } from "lucide-react";

export function ListCard({
  list,
  active,
  onSelect,
}: {
  list: List;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onSelect}
      className={`relative isolate flex min-w-0 flex-col gap-3 overflow-hidden rounded-2xl border bg-zinc-900 p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-orange-400 ${active ? "border-orange-400" : "border-white/10 hover:border-white/30"}`}
    >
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
        <span className="block truncate font-semibold">{list.name}</span>
        <span className="block text-xs text-zinc-400">
          {list.member_count} membros
        </span>
      </span>
    </button>
  );
}
