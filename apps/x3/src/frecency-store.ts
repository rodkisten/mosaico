import { accountId, read, save } from "./list-cache";
import { recordUsage, type Usage } from "./frecency";

export type UsageMap = Record<string, Usage>;
export const readUsage = (account: string) =>
  read<UsageMap>("list-usage", {}, account);

export async function confirmListUsage(id: string, account: string) {
  if (!account || !/^\d+$/.test(id)) throw Error("Invalid usage identity");
  const update = async () => {
    const usage = await readUsage(account);
    usage[id] = recordUsage(usage[id]);
    await save("list-usage", usage, account);
    await save("recent-list", id, account);
    return usage;
  };
  return navigator.locks.request("x3:list-usage:" + account, update);
}
