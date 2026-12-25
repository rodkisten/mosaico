import { ActivitySummaryCard } from "../../../packages/shared-ui/src/activity/activity-summary-card";
import { matchesActivity } from "../../../packages/shared-ui/src/activity/activity-filter";
import { useActivityFilter } from "../../../packages/shared-ui/src/activity/use-activity-filter";
import { ActivityFilterControl } from "../../../packages/shared-ui/src/activity/activity-filter-control";
import { useUserActivity } from "./use-user-activity";
import { ActivityIndicators } from "../../../packages/shared-ui/src/activity/activity-indicators";
import { ProfileDestination } from "./profile-destination";
import type { Dispatch, SetStateAction } from "react";
import { Users, UserRound } from "lucide-react";
import { AuthorAvatar } from "../../../packages/shared-ui/src/avatar/author-avatar";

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
  activityAccount,
  visible,
  lists,
  active,
  selected,
  setSelected,
  onListSelect,
}: {
  activityAccount: string;
  visible: User[];
  lists: List[];
  active: string;
  selected: string[];
  setSelected: Dispatch<SetStateAction<string[]>>;
  onListSelect?: (id: string) => void;
}) {
  const activity = useUserActivity(
    activityAccount,
    visible.map((user) => user.id),
  );

  const activityFilter = useActivityFilter(activityAccount, "studio");

  const filtered = visible.filter((user) =>
    matchesActivity(activityFilter.filter, activity.data?.[user.id]?.counts),
  );

  return (
    <div className="overflow-hidden rounded-3xl border border-white/10 bg-zinc-900/50">
      {activityAccount && (
        <div className="border-b border-white/10 p-3">
          <ActivityFilterControl
            value={activityFilter.filter}
            onChange={activityFilter.setFilter}
            total={visible.length}
            visible={filtered.length}
          />
          <ActivitySummaryCard
            authors={visible.map((user) => user.id)}
            snapshots={activity.data}
            loading={activity.isFetching}
            failed={activity.isError}
          />
        </div>
      )}
      {filtered.length === 0 ? (
        <div className="p-8 text-center text-zinc-400">
          <Users className="mx-auto mb-3" />
          Nenhum usuário encontrado.
        </div>
      ) : (
        filtered.map((u) => (
          <div
            key={u.id}
            className="flex min-w-0 items-center gap-2 border-b border-white/5 px-3 py-2 last:border-0"
          >
            {active && (
              <input
                type="checkbox"
                className="size-5 shrink-0 accent-primary"
                aria-label={"Selecionar " + u.profile.username}
                checked={selected.includes(u.id)}
                onChange={(e) =>
                  setSelected((s) =>
                    e.target.checked
                      ? s.includes(u.id)
                        ? s
                        : [...s, u.id]
                      : s.filter((x) => x !== u.id),
                  )
                }
              />
            )}
            <AuthorAvatar src={u.profile.avatarUrl} Icon={UserRound} />
            <div className="min-w-0 flex-1">
              <ProfileDestination profile={u.profile} />
              <p className="truncate text-xs text-zinc-400">
                @{u.profile.username}
              </p>
              {activityAccount && (
                <div className="mt-1">
                  {activity.data?.[u.id] ? (
                    <ActivityIndicators counts={activity.data[u.id].counts} />
                  ) : (
                    <span className="text-xs text-zinc-400">
                      {activity.isFetching
                        ? "Carregando atividade…"
                        : "Atividade indisponível"}
                    </span>
                  )}
                </div>
              )}
              <div className="mt-1 flex min-w-0 flex-wrap gap-1">
                {u.listIds.map((id) => (
                  <button
                    type="button"
                    key={id}
                    disabled={!onListSelect || !lists.some((l) => l.id === id)}
                    aria-pressed={active === id}
                    onClick={() => onListSelect?.(id)}
                    className="max-w-full truncate rounded-full bg-zinc-800 px-2 py-1 text-xs hover:bg-zinc-700 aria-pressed:bg-orange-500/20 aria-pressed:text-orange-300 disabled:opacity-60"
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
