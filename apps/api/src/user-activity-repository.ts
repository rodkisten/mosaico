export const MAX_ACTIVITY_AUTHORS = 50;

export interface UserActivityCounts {
  captured: number;
  saved: null;
  sent: number;
  pending: number;
  failed: number;
  uncertain: number;
}

interface ActivityRow {
  author_id: string;
  captured: number;
  sent: number;
  pending: number;
  failed: number;
  uncertain: number;
}

const numericId = /^\d{1,30}$/;

function emptyCounts(): UserActivityCounts {
  return {
    captured: 0,
    saved: null,
    sent: 0,
    pending: 0,
    failed: 0,
    uncertain: 0,
  };
}

function validId(value: string): boolean {
  return typeof value === "string" && numericId.test(value);
}

export async function readUserActivity(
  db: D1Database,
  accountId: string,
  authorIds: readonly string[],
): Promise<Record<string, UserActivityCounts>> {
  if (
    !validId(accountId) ||
    authorIds.length > MAX_ACTIVITY_AUTHORS ||
    !authorIds.every(validId)
  ) {
    throw new Error("INVALID_ACTIVITY_REQUEST");
  }

  const ids = [...new Set(authorIds)];

  const users: Record<string, UserActivityCounts> = Object.fromEntries(
    ids.map((id) => [id, emptyCounts()]),
  );

  if (ids.length === 0) return users;

  const placeholders = ids.map(() => "?").join(", ");

  const result = await db
    .prepare(`
    SELECT
      t.author_id,
      COUNT(DISTINCT t.tweet_id) AS captured,
      COUNT(DISTINCT CASE
        WHEN d.state = 'sent'
        THEN t.tweet_id END) AS sent,
      COUNT(DISTINCT CASE
        WHEN d.state IN ('pending', 'sending')
        THEN t.tweet_id END) AS pending,
      COUNT(DISTINCT CASE
        WHEN d.state = 'failed'
        THEN t.tweet_id END) AS failed,
      COUNT(DISTINCT CASE
        WHEN d.state = 'uncertain'
        THEN t.tweet_id END) AS uncertain
    FROM captured_tweets AS t
    LEFT JOIN capture_delivery_outbox AS d
      ON d.account_id = t.account_id
      AND d.tweet_id = t.tweet_id
    WHERE t.account_id = ?
      AND t.author_id IN (${placeholders})
    GROUP BY t.author_id
  `)
    .bind(accountId, ...ids)
    .all<ActivityRow>();

  for (const row of result.results) {
    users[row.author_id] = {
      captured: row.captured,
      saved: null,
      sent: row.sent,
      pending: row.pending,
      failed: row.failed,
      uncertain: row.uncertain,
    };
  }

  return users;
}
