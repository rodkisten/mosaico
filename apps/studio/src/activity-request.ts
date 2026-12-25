import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import {
  ACTIVITY_BATCH_LIMIT,
  validActivityId,
  parseActivityBatch,
} from "../../../packages/shared-ui/src/activity/activity-response";

function validate(value: unknown) {
  if (!value || typeof value !== "object") {
    throw Error("Invalid activity request");
  }

  const data = value as Record<string, unknown>;

  if (
    !validActivityId(data.accountId) ||
    !Array.isArray(data.authorIds) ||
    data.authorIds.length > ACTIVITY_BATCH_LIMIT ||
    !data.authorIds.every(validActivityId)
  ) {
    throw Error("Invalid activity identity");
  }

  return {
    accountId: data.accountId,
    authorIds: [...new Set<string>(data.authorIds)],
  };
}

export const activityRequest = createServerFn({ method: "POST" })
  .validator(validate)
  .handler(async ({ data }) => {
    const bindings = env as unknown as {
      LISTS_API_TOKEN?: string;
      MOSAICO_API?: { fetch: typeof fetch };
    };

    if (!bindings.LISTS_API_TOKEN || !bindings.MOSAICO_API) {
      throw Error("Activity service unavailable");
    }

    const response = await bindings.MOSAICO_API.fetch(
      "https://dev.mosaico.migos.club/v1/activity/" +
        data.accountId +
        "/users/batch",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + bindings.LISTS_API_TOKEN,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ authorIds: data.authorIds }),
      },
    );

    if (!response.ok) {
      throw Error("Activity API: " + response.status);
    }

    return parseActivityBatch(
      await response.json(),
      data.accountId,
      data.authorIds,
    );
  });
