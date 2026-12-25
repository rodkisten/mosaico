import { createActivityClient } from "../../../packages/shared-ui/src/activity/activity-client";
import { validActivityId } from "../../../packages/shared-ui/src/activity/activity-response";
import { accountId } from "./list-cache";
import { mosaicoRequest } from "./mosaico-client";

export const userActivityClient = createActivityClient(
  async (account, authors) => {
    if (!validActivityId(account) || account !== accountId()) {
      throw Error("Conta alterada");
    }

    const response = await mosaicoRequest<unknown>(
      account,
      "POST",
      "/activity/" + account + "/users/batch",
      { authorIds: authors },
    );

    if (account !== accountId()) {
      throw Error("Conta alterada");
    }

    return response;
  },
);
