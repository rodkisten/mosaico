import { isIPv4 } from "node:net";

export const MAX_MEDIA_BYTES = 2_000_000_000;

export interface MediaPolicy {
  origins: ReadonlySet<string>;
  destinations: ReadonlySet<string>;
  maximumBytes: number;
}

export function destinationKey(chatId: string, threadId?: number): string {
  if (!/^-?\d{1,20}$/.test(chatId)) {
    throw new Error("DESTINATION_INVALID");
  }

  if (threadId === undefined) return chatId;

  if (!Number.isSafeInteger(threadId) || threadId <= 0) {
    throw new Error("THREAD_INVALID");
  }

  return `${chatId}:${threadId}`;
}

export function assertDestination(
  policy: MediaPolicy,
  chatId: string,
  threadId?: number,
): void {
  const key = destinationKey(chatId, threadId);

  if (!policy.destinations.has(key)) {
    throw new Error("DESTINATION_DENIED");
  }
}

export function assertMediaSize(policy: MediaPolicy, bytes: number): void {
  if (
    !Number.isSafeInteger(bytes) ||
    bytes <= 0 ||
    bytes > policy.maximumBytes ||
    bytes > MAX_MEDIA_BYTES
  ) {
    throw new Error("MEDIA_SIZE_INVALID");
  }
}

export function authorizedMediaUrl(policy: MediaPolicy, value: string): URL {
  const url = new URL(value);

  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    url.hash ||
    !policy.origins.has(url.origin)
  ) {
    throw new Error("MEDIA_ORIGIN_DENIED");
  }

  return url;
}

export function isPublicIPv4(address: string): boolean {
  if (!isIPv4(address)) return false;

  const [a, b, c] = address.split(".").map(Number);

  const blocked =
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113);

  return !blocked;
}

export function safeMediaFilename(value: string): string {
  if (
    !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value) ||
    value === "." ||
    value === ".."
  ) {
    throw new Error("FILENAME_INVALID");
  }

  return value;
}
