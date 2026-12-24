export type RelayChannel = {
  id: string;
  name: string;
};

type Snapshot = {
  version: 1;
  scope: string;
  updatedAt: number;
  channels: RelayChannel[];
};

export async function relayChannelScope(
  account: string,
  url: string,
  token: string,
): Promise<string> {
  if (!/^\d+$/.test(account)) {
    throw new Error("Invalid relay account");
  }

  const bytes = new TextEncoder().encode(
    JSON.stringify([account, url.trim(), token]),
  );

  const hash = await crypto.subtle.digest("SHA-256", bytes);

  return Array.from(new Uint8Array(hash))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export function normalizeRelayChannels(response: unknown): RelayChannel[] {
  const value =
    response && typeof response === "object"
      ? (response as Record<string, unknown>)
      : {};

  const rows = Array.isArray(response)
    ? response
    : Array.isArray(value.channels)
      ? value.channels
      : Array.isArray(value.data)
        ? value.data
        : null;

  if (!rows) {
    throw new Error("Invalid relay channel response");
  }

  const result = new Map<string, RelayChannel>();

  for (const row of rows) {
    if (typeof row === "string") {
      const id = row.trim();
      if (id) result.set(id, { id, name: id });
      continue;
    }

    if (!row || typeof row !== "object") continue;

    const id = row.id ?? row.channel ?? row.chat_id ?? row.key;

    if (typeof id !== "string" && typeof id !== "number") {
      continue;
    }

    const key = String(id).trim();
    if (!key) continue;

    const label = row.name ?? row.title ?? row.label ?? key;

    result.set(key, {
      id: key,
      name: typeof label === "string" ? label : key,
    });
  }

  if (rows.length && !result.size) {
    throw new Error("No valid relay channels in response");
  }

  return [...result.values()];
}

export function encodeRelayChannelCache(
  scope: string,
  channels: RelayChannel[],
): string {
  const snapshot: Snapshot = {
    version: 1,
    scope,
    updatedAt: Date.now(),
    channels,
  };

  return JSON.stringify(snapshot);
}

export function decodeRelayChannelCache(
  raw: string,
  scope: string,
): RelayChannel[] | undefined {
  try {
    const value = JSON.parse(raw) as Snapshot;

    if (
      !value ||
      value.version !== 1 ||
      value.scope !== scope ||
      !Number.isFinite(value.updatedAt) ||
      !Array.isArray(value.channels)
    ) {
      return undefined;
    }

    return normalizeRelayChannels(value.channels);
  } catch {
    return undefined;
  }
}
