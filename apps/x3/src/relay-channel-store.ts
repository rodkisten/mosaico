import {
  normalizeRelayChannels,
  type RelayChannel,
} from "./relay-channel-cache.ts";

type Entry = {
  channels: RelayChannel[];
  expiresAt: number;
};

const TTL = 60_000;
const LIMIT = 32;

export function createRelayChannelStore(now: () => number = Date.now) {
  const cache = new Map<string, Entry>();
  const pending = new Map<string, Promise<RelayChannel[]>>();

  function remember(scope: string, channels: RelayChannel[]) {
    cache.delete(scope);
    cache.set(scope, {
      channels,
      expiresAt: now() + TTL,
    });

    while (cache.size > LIMIT) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
  }

  function discover(
    scope: string,
    request: () => Promise<unknown>,
    force = false,
  ): Promise<RelayChannel[]> {
    const active = pending.get(scope);
    if (active) return active;

    const previous = cache.get(scope);

    if (!force && previous && previous.expiresAt > now()) {
      return Promise.resolve(previous.channels);
    }

    const task = Promise.resolve()
      .then(request)
      .then(normalizeRelayChannels)
      .then((channels) => {
        remember(scope, channels);
        return channels;
      })
      .finally(() => {
        pending.delete(scope);
      });

    pending.set(scope, task);
    return task;
  }

  return { discover };
}

export const relayChannelStore = createRelayChannelStore();
