import { useQuery } from "@tanstack/react-query";
import { validActivityId } from "../../../packages/shared-ui/src/activity/activity-response";
import { userActivityClient } from "./user-activity-client";
import { accountId } from "./list-cache";

export function useUserActivity(
  account: string,
  authors: readonly (string | undefined)[],
  enabled: boolean,
) {
  const ids = [...new Set(authors.filter(validActivityId))].sort();

  return useQuery({
    queryKey: ["mosaico", "user-activity", account, ids],
    enabled:
      enabled &&
      validActivityId(account) &&
      account === accountId() &&
      ids.length > 0,
    queryFn: () => userActivityClient.read(account, ids),
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    retry: false,
  });
}
