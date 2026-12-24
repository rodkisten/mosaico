import { json } from "../http/response";
import {
  parseTelegramDestination,
  resolveDefaultTelegramChatId,
} from "../services/channels";
import type { Env } from "../types";

export function handleDefaultDestination(env: Env): Response {
  const raw = resolveDefaultTelegramChatId(env);
  const destination = raw ? parseTelegramDestination(raw) : null;

  const valid =
    destination &&
    /^-?[0-9]+$/.test(destination.chatId) &&
    destination.key.length <= 80;

  const response = valid
    ? json({
        ok: true,
        destinationId: destination.key,
      })
    : json(
        {
          ok: false,
          error: "DEFAULT_DESTINATION_UNAVAILABLE",
        },
        503,
      );

  response.headers.set("Cache-Control", "no-store");

  return response;
}
