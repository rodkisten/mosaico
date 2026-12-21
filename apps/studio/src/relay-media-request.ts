import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";

export const relayMediaRequest = createServerFn({ method: "POST" })
  .validator((raw: unknown) => {
    if (!raw || typeof raw !== "object") {
      throw new Error("Identificador inválido");
    }
    const key = (raw as Record<string, unknown>).key;
    if (typeof key !== "string" || !/^[A-Za-z0-9_:.-]{1,220}$/.test(key)) {
      throw new Error("Identificador de mídia inválido");
    }
    return { key };
  })
  .handler(async ({ data }) => {
    const bindings = env as unknown as {
      RELAY_ADMIN_TOKEN?: string;
      MOSAICO_API?: { fetch: typeof fetch };
    };
    if (!bindings.RELAY_ADMIN_TOKEN || !bindings.MOSAICO_API) {
      throw new Error("Relay não configurado");
    }
    // Keep ':' unescaped: Mosaico's media path rejects percent-encoded keys.
    const response = await bindings.MOSAICO_API.fetch(
      "https://mosaico.migos.club/v1/relay/media/" + data.key,
      {
        headers: {
          Authorization: "Bearer " + bindings.RELAY_ADMIN_TOKEN,
          Accept: "application/json",
        },
        redirect: "manual",
      },
    );
    if (response.status === 404) return null;
    if (!response.ok) throw new Error("Relay API: " + response.status);
    if (!response.headers.get("content-type")?.includes("application/json")) {
      throw new Error("Resposta de mídia inválida");
    }
    const body: unknown = await response.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new Error("Dados de mídia inválidos");
    }
    const value = body as Record<string, unknown>;
    if (value.ok !== true || !value.media || typeof value.media !== "object") {
      throw new Error("Resposta de mídia incompleta");
    }
    return JSON.stringify(value);
  });
