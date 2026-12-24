import { accountId, read, save, updateCachedValue } from "./list-cache";
import { recordUsage, type Usage } from "./frecency";

export type UsageMap = Record<string, Usage>;
export const readUsage = (account: string) =>
  read<UsageMap>("list-usage", {}, account);

export async function confirmListUsage(id: string, account: string) {
  if (!account || !/^\d+$/.test(id)) throw Error("Invalid usage identity");
  if (account !== accountId()) throw Error("Conta alterada");

  const usage = await updateCachedValue<UsageMap>(
    "list-usage",
    {},
    (previous) => ({
      ...previous,
      [id]: recordUsage(previous[id]),
    }),
    account,
  );

  await save("recent-list", id, account);

  return usage;
}
