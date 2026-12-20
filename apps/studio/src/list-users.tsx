import type { Dispatch, SetStateAction } from "react";
import { Users } from "lucide-react";
import { openXNative } from "./x-native-link";

type List = {
  id: string;
  name: string;
};

type User = {
  id: string;
  profile: {
    username: string;
    name?: string;
    avatarUrl?: string;
  };
  listIds: string[];
};

export function ListUsers({
  visible,
  lists,
  active,
  selected,
  setSelected,
  onListSelect,
}: {
  visible: User[];
  lists: List[];
  active: string;
  selected: string[];
  setSelected: Dispatch<SetStateAction<string[]>>;
  onListSelect?: (id: string) => void;
}) {
  return (
    <div className="overflow-hidden rounded-3xl border border-white/10 bg-zinc-900/50">
      {visible.length === 0 ? (
        <div className="p-8 text-center text-zinc-400">
          <Users className="mx-auto mb-3" />
          Nenhum usuário encontrado.
        </div>
      ) : (
        visible.map((u) => (
          <div
            key={u.id}
            className="flex items-center gap-3 border-b border-white/5 p-4 last:border-0"
          >
            {active && (
              <input
                type="checkbox"
                aria-label={"Selecionar " + u.profile.username}
                checked={selected.includes(u.id)}
                onChange={(e) =>
                  setSelected((s) =>
                    e.target.checked
                      ? [...s, u.id]
                      : s.filter((x) => x !== u.id),
                  )
                }
              />
            )}
            {u.profile.avatarUrl ? (
              <img
                src={u.profile.avatarUrl}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                className="size-11 rounded-full object-cover"
              />
            ) : (
              <div className="grid size-11 place-items-center rounded-full bg-zinc-800">
                <Users className="size-5" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <a
                href={"https://x.com/" + encodeURIComponent(u.profile.username)}
                onClick={(event) => {
                  if (
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey
                  )
                    return;
                  event.preventDefault();
                  openXNative(
                    "twitter://user?screen_name=" +
                      encodeURIComponent(u.profile.username),
                    event.currentTarget.href,
                  );
                }}
                className="font-medium"
              >
                {u.profile.name || u.profile.username}
              </a>
              <p className="truncate text-xs text-zinc-400">
                @{u.profile.username}
              </p>
              <div className="mt-2 flex flex-wrap gap-1">
                {u.listIds.map((id) => (
                  <button
                    type="button"
                    key={id}
                    disabled={!onListSelect || !lists.some((l) => l.id === id)}
                    aria-pressed={active === id}
                    onClick={() => onListSelect?.(id)}
                    className="rounded-full bg-zinc-800 px-2 py-1 text-[10px] hover:bg-zinc-700 aria-pressed:bg-orange-500/20 aria-pressed:text-orange-300 disabled:opacity-60"
                  >
                    {lists.find((l) => l.id === id)?.name ?? id}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
