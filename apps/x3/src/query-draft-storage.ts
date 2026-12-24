import { storageKey } from "./channel";

export function queryDraftKey(account: string): string {
  if (!/^\d+$/.test(account)) {
    throw new Error("Invalid query draft account");
  }

  return storageKey("x3.hashtag-query.v1:" + account);
}

export function readQueryDraft(
  account: string,
  storage?: Pick<Storage, "getItem">,
): string {
  if (!/^\d+$/.test(account)) return "";

  try {
    return (storage ?? localStorage).getItem(queryDraftKey(account)) ?? "";
  } catch {
    return "";
  }
}

export function writeQueryDraft(
  account: string,
  value: string,
  storage?: Pick<Storage, "setItem" | "removeItem">,
): boolean {
  if (!/^\d+$/.test(account)) return false;

  try {
    const target = storage ?? localStorage;
    const key = queryDraftKey(account);

    if (value) {
      target.setItem(key, value);
    } else {
      target.removeItem(key);
    }

    return true;
  } catch {
    return false;
  }
}
