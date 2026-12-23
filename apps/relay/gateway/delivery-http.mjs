import { createHash } from "node:crypto";
import { normalizePresentation } from "./presentation.mjs";

const ID = /^[a-f0-9]{64}$/;

function publicDelivery(row) {
  return {
    id: row.id,
    jobId: row.job_id,
    destination: row.destination,
    state: row.state,
    messageId: row.message_id,
    error: row.error,
    updatedAt: row.updated_at,
  };
}

async function readJson(request) {
  const length = request.headers["content-length"];

  if (
    typeof length !== "string" ||
    !/^\d{1,5}$/.test(length) ||
    Number(length) < 2 ||
    Number(length) > 16384 ||
    request.headers["transfer-encoding"] ||
    request.headers["content-type"]?.split(";")[0] !== "application/json"
  ) {
    throw new Error("INVALID_BODY");
  }

  const chunks = [];
  let bytes = 0;

  for await (const chunk of request) {
    bytes += chunk.length;

    if (bytes > 16384 || bytes > Number(length)) {
      throw new Error("INVALID_BODY");
    }

    chunks.push(chunk);
  }

  if (bytes !== Number(length)) {
    throw new Error("INVALID_BODY");
  }

  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export function deliveryIdentity(jobId, destination) {
  return createHash("sha256")
    .update(JSON.stringify([jobId, destination]))
    .digest("hex");
}

export function createDeliveryHandler({ store, pump }) {
  return async function handle(request, response, json) {
    const match = /^\/v1\/deliveries(?:\/([a-f0-9]{64}))?$/.exec(
      request.url || "",
    );

    if (!match) return false;

    const id = match[1];

    if (request.method === "GET" && id) {
      if (
        request.headers["transfer-encoding"] ||
        Number(request.headers["content-length"] || 0) !== 0
      ) {
        json(response, 400, {
          ok: false,
          error: "BODY_NOT_ALLOWED",
        });

        return true;
      }

      const row = store.status(id);

      json(
        response,
        row ? 200 : 404,
        row
          ? { ok: true, delivery: publicDelivery(row) }
          : { ok: false, error: "DELIVERY_NOT_FOUND" },
      );

      return true;
    }

    if (request.method !== "POST" || id) {
      json(response, 405, {
        ok: false,
        error: "METHOD_NOT_ALLOWED",
      });

      return true;
    }

    let input;

    try {
      input = await readJson(request);

      if (
        !input ||
        typeof input !== "object" ||
        typeof input.jobId !== "string" ||
        !ID.test(input.jobId) ||
        typeof input.destination !== "string" ||
        !/^-?[1-9]\d{0,15}(?::[1-9]\d{0,15})?$/.test(input.destination)
      ) {
        throw new Error("INVALID_DELIVERY");
      }

      const [chat, topic] = input.destination.split(":");

      if (
        !Number.isSafeInteger(Number(chat)) ||
        (topic && !Number.isSafeInteger(Number(topic)))
      ) {
        throw new Error("INVALID_DESTINATION");
      }

      input.presentation = normalizePresentation(input.presentation);
    } catch {
      if (!response.destroyed) {
        json(response, 400, {
          ok: false,
          error: "INVALID_DELIVERY",
        });
      }

      return true;
    }

    let row;

    try {
      row = store.enqueue({
        id: deliveryIdentity(input.jobId, input.destination),
        jobId: input.jobId,
        destination: input.destination,
        presentation: input.presentation,
      });
    } catch (error) {
      const conflict = error.message === "DELIVERY_CONFLICT";

      json(response, conflict ? 409 : 503, {
        ok: false,
        error: conflict ? "DELIVERY_CONFLICT" : "DELIVERY_UNAVAILABLE",
      });

      return true;
    }

    json(response, 202, {
      ok: true,
      delivery: publicDelivery(row),
    });

    void pump.tick();

    return true;
  };
}
