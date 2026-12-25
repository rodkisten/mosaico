import { validActivityId } from "./activity-response.ts";
import type { ActivitySnapshot } from "./activity-cache";
import type { ActivityCounts } from "./activity-response";

export function summarizeActivity(
  authors: readonly (string | undefined)[],
  snapshots?: Readonly<Record<string, ActivitySnapshot>>,
) {
  const ids = [...new Set(authors.filter(validActivityId))];

  const counts: ActivityCounts = {
    captured: 0,
    saved: null,
    sent: 0,
    pending: 0,
    failed: 0,
    uncertain: 0,
  };

  let observed = 0;
  let oldest: number | null = null;

  for (const id of ids) {
    const snapshot = snapshots?.[id];
    if (!snapshot) continue;

    observed++;

    oldest =
      oldest === null
        ? snapshot.observedAt
        : Math.min(oldest, snapshot.observedAt);

    counts.captured += snapshot.counts.captured;
    counts.sent += snapshot.counts.sent;
    counts.pending += snapshot.counts.pending;
    counts.failed += snapshot.counts.failed;
    counts.uncertain += snapshot.counts.uncertain;
  }

  const unidentified = authors.filter((id) => !validActivityId(id)).length;

  return {
    counts: observed > 0 ? counts : undefined,
    authors: ids.length,
    observed,
    unidentified,
    missing: ids.length - observed,
    complete: ids.length > 0 && observed === ids.length && unidentified === 0,
    oldest,
  };
}
