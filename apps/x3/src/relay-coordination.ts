import { storageKey } from "./channel";

export async function withRelayLock<T>(
  account: string,
  scope: "queue" | "delivery",
  run: () => Promise<T>,
): Promise<T> {
  if (!navigator.locks) {
    throw Error(
      "Web Locks indisponível. " +
        "Não é possível garantir uma fila segura entre abas.",
    );
  }

  return navigator.locks.request(
    storageKey(`relay:${scope}:${account}`),
    { mode: "exclusive" },
    run,
  );
}

export function relayIdentity(
  tweetId: string,
  action: string,
  origin: string,
  channel: string,
) {
  return JSON.stringify([
    tweetId,
    action,
    new URL(origin).origin,
    channel.trim(),
  ]);
}

export function relayCooldownKey(account: string) {
  return storageKey(`relay:cooldown:${account}`);
}

export function relayCooldown(account: string) {
  return Number(localStorage.getItem(relayCooldownKey(account))) || 0;
}

export function deferRelay(account: string, until: number) {
  localStorage.setItem(
    relayCooldownKey(account),
    String(Math.max(relayCooldown(account), until)),
  );
}
