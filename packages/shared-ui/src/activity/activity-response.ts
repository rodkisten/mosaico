export const ACTIVITY_BATCH_LIMIT = 50;

export type ActivityCounts = {
  captured: number;
  saved: number | null;
  sent: number;
  pending: number;
  failed: number;
  uncertain: number;
};

export type ActivityBatch = {
  accountId: string;
  scope: "smart-capture";
  observedAt: number;
  users: Record<string, ActivityCounts>;
};

export function validActivityId(value: unknown): value is string {
  return typeof value === "string" && /^\d{1,30}$/.test(value);
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw Error("Invalid activity response object");
  }

  return value as Record<string, unknown>;
}

function count(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw Error("Invalid activity count");
  }

  return value;
}

export function parseActivityCounts(value: unknown): ActivityCounts {
  const row = record(value);

  return {
    captured: count(row.captured),
    saved: row.saved === null ? null : count(row.saved),
    sent: count(row.sent),
    pending: count(row.pending),
    failed: count(row.failed),
    uncertain: count(row.uncertain),
  };
}

export function activityAuthorBatches(authors: readonly string[]): string[][] {
  if (!authors.every(validActivityId)) {
    throw Error("Invalid activity author");
  }

  const unique = [...new Set(authors)];
  const batches: string[][] = [];

  for (let i = 0; i < unique.length; i += ACTIVITY_BATCH_LIMIT) {
    batches.push(unique.slice(i, i + ACTIVITY_BATCH_LIMIT));
  }

  return batches;
}

export function parseActivityBatch(
  value: unknown,
  accountId: string,
  authorIds: readonly string[],
): ActivityBatch {
  const response = record(value);

  if (
    !validActivityId(accountId) ||
    response.accountId !== accountId ||
    response.scope !== "smart-capture"
  ) {
    throw Error("Activity response identity mismatch");
  }

  const rows = record(response.users);
  const users: Record<string, ActivityCounts> = {};

  for (const id of authorIds) {
    if (!validActivityId(id) || !Object.hasOwn(rows, id)) {
      throw Error("Missing activity author");
    }

    users[id] = parseActivityCounts(rows[id]);
  }

  return {
    accountId,
    scope: "smart-capture",
    observedAt: count(response.observedAt),
    users,
  };
}
