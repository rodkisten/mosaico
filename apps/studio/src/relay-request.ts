import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";

const sections = [
  "channel-stats",
  "overview",
  "queue",
  "deliveries",
  "channels",
  "media",
] as const;
type Section = (typeof sections)[number];

function validate(raw: unknown) {
  if (!raw || typeof raw !== "object") throw new Error("Invalid request");
  const value = raw as Record<string, unknown>;
  const section = sections.find((item) => item === value.section);
  if (!section) throw new Error("Invalid section");
  const offset = Number(value.offset ?? 0);
  if (!Number.isInteger(offset) || offset < 0 || offset > 100000) {
    throw new Error("Invalid offset");
  }
  const status = typeof value.status === "string" ? value.status : "";
  const destination =
    typeof value.destination === "string" ? value.destination : "";
  if (
    status &&
    ![
      "queued",
      "processing",
      "retry",
      "uncertain",
      "sent",
      "failed",
      "cancelled",
    ].includes(status)
  ) {
    throw new Error("Invalid status");
  }
  if (destination && !/^-?\d+(?::\d+)?$/.test(destination)) {
    throw new Error("Invalid destination");
  }
  return { section, offset, status, destination };
}

export const relayRequest = createServerFn({ method: "POST" })
  .validator(validate)
  .handler(async ({ data }) => {
    const bindings = env as unknown as {
      RELAY_ADMIN_TOKEN?: string;
      MOSAICO_API?: { fetch: typeof fetch };
    };
    if (!bindings.RELAY_ADMIN_TOKEN || !bindings.MOSAICO_API) {
      throw new Error("Relay não configurado");
    }
    const query = new URLSearchParams({
      limit: "50",
      offset: String(data.offset),
    });
    if (data.status) query.set("status", data.status);
    if (data.destination) query.set("destination", data.destination);
    const response = await bindings.MOSAICO_API.fetch(
      "https://mosaico.migos.club/v1/relay/" +
        data.section +
        "?" +
        query.toString(),
      {
        headers: {
          Authorization: "Bearer " + bindings.RELAY_ADMIN_TOKEN,
          Accept: "application/json",
        },
        redirect: "manual",
      },
    );
    if (!response.ok) throw new Error("Relay API: " + response.status);
    return await response.text();
  });

export type { Section };
