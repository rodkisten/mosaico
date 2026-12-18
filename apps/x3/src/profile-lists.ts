import { accountId, read, save } from "./list-cache";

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
  await navigator.locks.request(
    "x3:profile-membership:" + account,
    async () => {
      const rows = await read<Confirmed>("confirmed-memberships", {}, account);
      rows[listId + ":" + userId] = { handle, userId, listId };
      await save("confirmed-memberships", rows, account);
    },
  );
  document.dispatchEvent(new Event("x3:membership-changed"));
}
