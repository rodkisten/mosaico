import { RELAY_LIMITS } from "../config/constants";

export const RELAY_BOT_THRESHOLD_BYTES = RELAY_LIMITS.telegramUploadOtherBytes;

export type MediaTransportDecision =
  | {
      transport: "worker";
      bytes: number;
    }
  | {
      transport: "relay-bot";
      bytes: number;
    }
  | {
      transport: "blocked";
      reason:
        | "SIZE_UNKNOWN"
        | "SIZE_INVALID"
        | "SIZE_CONFLICT"
        | "RELAY_BOT_UNAVAILABLE";
    };

export interface MediaTransportInput {
  verifiedBytes?: number | null;
  observedBytes?: number | null;
  relayBotAvailable: boolean;
}

function isValidSize(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

export function selectMediaTransport(
  input: MediaTransportInput,
): MediaTransportDecision {
  const verified = input.verifiedBytes;
  const observed = input.observedBytes;

  if (
    (verified != null && !isValidSize(verified)) ||
    (observed != null && !isValidSize(observed))
  ) {
    return {
      transport: "blocked",
      reason: "SIZE_INVALID",
    };
  }

  if (verified != null && observed != null && verified !== observed) {
    return {
      transport: "blocked",
      reason: "SIZE_CONFLICT",
    };
  }

  const bytes = observed ?? verified;

  if (bytes == null) {
    return {
      transport: "blocked",
      reason: "SIZE_UNKNOWN",
    };
  }

  if (bytes <= RELAY_BOT_THRESHOLD_BYTES) {
    return {
      transport: "worker",
      bytes,
    };
  }

  if (!input.relayBotAvailable) {
    return {
      transport: "blocked",
      reason: "RELAY_BOT_UNAVAILABLE",
    };
  }

  return {
    transport: "relay-bot",
    bytes,
  };
}
