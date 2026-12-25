import { storageKey } from "./channel";
import { createResilientStorage } from "../../../packages/shared-ui/src/storage/resilient-storage";

const drafts = createResilientStorage();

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

  return drafts.read(queryDraftKey(account), storage) ?? "";
}

export function writeQueryDraft(
  account: string,
  value: string,
  storage?: Pick<Storage, "setItem" | "removeItem">,
): boolean {
  if (!/^\d+$/.test(account)) return false;

  return drafts.write(queryDraftKey(account), value || null, storage);
}
