import { accountId, read, save } from "./list-cache";
import { withSafeLock } from "./safe-lock";

export type Confirmed = Record<
  string,
  { handle: string; userId: string; listId: string }
>;

export async function rememberMembership(
  account: string,
  handle: string,
  userId: string,
  listId: string,
) {
  if (!account || account !== accountId()) return;

  await withSafeLock("x3:profile-membership:" + account, async () => {
    if (account !== accountId()) return;

    const rows = await read<Confirmed>("confirmed-memberships", {}, account);

    if (account !== accountId()) return;
    rows[listId + ":" + userId] = { handle, userId, listId };
    await save("confirmed-memberships", rows, account);
  });
  if (account === accountId()) {
    document.dispatchEvent(new Event("x3:membership-changed"));
  }
}
