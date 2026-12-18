import { identity } from "./channel";
import { validVersion } from "./channel-catalog";

declare const __X3_VERSION__: string;

export interface ChannelPresence {
  id: string;
  branch: string;
  version: string;
  observedAt: number;
}

const prefix = "x3:channel-presence:v1:";

export function rememberChannel() {
  const presence: ChannelPresence = {
    id: identity.id,
    branch: identity.branch,
    version: __X3_VERSION__,
    observedAt: Date.now(),
  };

  try {
    localStorage.setItem(prefix + identity.id, JSON.stringify(presence));
  } catch {}
}

export function observedChannel(
  id: string,
  branch: string,
): ChannelPresence | undefined {
  try {
    const raw = localStorage.getItem(prefix + id);

    if (!raw) return;

    const value = JSON.parse(raw);

    if (
      value.id !== id ||
      value.branch !== branch ||
      !validVersion(value.version) ||
      !Number.isFinite(value.observedAt)
    ) {
      return;
    }

    return value;
  } catch {
    return;
  }
}
