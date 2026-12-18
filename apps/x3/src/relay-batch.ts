export const RELAY_BATCH_SIZE = 5;

export type BatchDelivery = {
  id: string;
  url: string;
  channel: string;
  origin: string;
  nextAt: number;
  sentAt?: number;
  uncertain?: boolean;
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function selectRelayBatch<T extends BatchDelivery>(
  rows: T[],
  origin: string,
  now = Date.now(),
): T[] {
  const eligible = rows.filter(
    (row) =>
      !row.sentAt &&
      !row.uncertain &&
      row.origin === origin &&
      row.nextAt <= now,
  );

  const first = eligible[0];

  if (!first) return [];

  const selected: T[] = [];
  const urls = new Set<string>();

  for (const row of eligible) {
    if (row.channel !== first.channel) continue;

    const key = row.url.match(/\/status\/(\d+)/)?.[1] ?? row.url;

    if (urls.has(key)) continue;

    urls.add(key);
    selected.push(row);

    if (selected.length >= RELAY_BATCH_SIZE) break;
  }

  return selected;
}

export function relayRouting(channel: string) {
  return {
    channels: channel.trim() ? [channel.trim()] : [],
  };
}

export function relayCheckPayload(rows: BatchDelivery[]) {
  return {
    ...relayRouting(rows[0]?.channel ?? ""),
    items: rows.map((row) => ({
      url: row.url,
    })),
  };
}

export function relayBatchPayload(rows: BatchDelivery[]) {
  return {
    ...relayRouting(rows[0]?.channel ?? ""),
    force: false,
    concurrency: 1,
    includeThumbnail: false,
    items: rows.map((row) => ({
      url: row.url,
    })),
  };
}

export function confirmedRelayIndexes(
  response: unknown,
  count: number,
): Set<number> {
  const confirmed = new Set<number>();
  const data = record(response);

  if (!Array.isArray(data.results)) return confirmed;

  const seen = new Set<number>();
  const duplicates = new Set<number>();

  for (const raw of data.results) {
    const item = record(raw);
    const index = item.index;

    if (
      typeof index !== "number" ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= count
    ) {
      continue;
    }

    if (seen.has(index)) {
      duplicates.add(index);
      continue;
    }

    seen.add(index);

    if (item.valid !== true || item.exists !== true) continue;

    const channels = Object.values(record(item.requestedChannels));

    if (
      channels.length > 0 &&
      channels.every((channel) => record(channel).sent === true)
    ) {
      confirmed.add(index);
    }
  }

  for (const index of duplicates) {
    confirmed.delete(index);
  }

  return confirmed;
}
