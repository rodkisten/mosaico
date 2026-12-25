import { storageKey } from "./channel";
import { createResilientStorage } from "../../../packages/shared-ui/src/storage/resilient-storage";

const preferences = createResilientStorage();

function key(account: string) {
  return storageKey("x3:query-dock-open:v1:" + account);
}

export function readQueryDockOpen(account: string) {
  return /^\d+$/.test(account) && preferences.read(key(account)) === "1";
}

export function writeQueryDockOpen(account: string, open: boolean) {
  if (!/^\d+$/.test(account)) return false;

  return preferences.write(key(account), open ? "1" : "0");
}
