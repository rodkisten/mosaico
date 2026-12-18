import { storageKey } from "./channel";

export type LikesHistory = {
  version: 1;
  ids: string[];
  queued: number;
  startedAt: number;
  updatedAt: number;
};

export function emptyLikesHistory(): LikesHistory {
  return {
    version: 1,
    ids: [],
    queued: 0,
    startedAt: Date.now(),
    updatedAt: Date.now(),
  };
}

function historyKey(scope: string) {
  return storageKey("relay:likes-history:" + scope);
}

export function readLikesHistory(scope: string): LikesHistory {
  const raw = localStorage.getItem(historyKey(scope));

  if (!raw) return emptyLikesHistory();

  const value = JSON.parse(raw);

  if (
    value.version !== 1 ||
    !Array.isArray(value.ids) ||
    !value.ids.every(
      (id: unknown) => typeof id === "string" && /^\d+$/.test(id),
    ) ||
    !Number.isFinite(value.queued) ||
    !Number.isFinite(value.startedAt) ||
    !Number.isFinite(value.updatedAt)
  ) {
    throw Error("Checkpoint de likes inválido.");
  }

  return value;
}

export function writeLikesHistory(
  scope: string,
  ids: Set<string>,
  queued: number,
  startedAt: number,
) {
  const history: LikesHistory = {
    version: 1,
    ids: [...ids],
    queued,
    startedAt,
    updatedAt: Date.now(),
  };

  localStorage.setItem(historyKey(scope), JSON.stringify(history));
}

export function clearLikesHistory(scope: string) {
  localStorage.removeItem(historyKey(scope));
}
