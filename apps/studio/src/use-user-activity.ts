import { useQuery } from "@tanstack/react-query";
import { activityRequest } from "./activity-request";
import { createActivityClient } from "../../../packages/shared-ui/src/activity/activity-client";
import { validActivityId } from "../../../packages/shared-ui/src/activity/activity-response";

const client = createActivityClient((accountId, authorIds) =>
  activityRequest({
    data: {
      accountId,
      authorIds: [...authorIds],
    },
  }),
);

export function useUserActivity(account: string, authors: readonly string[]) {
  const ids = [...new Set(authors.filter(validActivityId))].sort();

  return useQuery({
    queryKey: ["mosaico", "user-activity", account, ids],
    enabled: validActivityId(account) && ids.length > 0,
    queryFn: () => client.read(account, ids),
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    retry: false,
  });
}
