import { createResilientStorage } from "../../../packages/shared-ui/src/storage/resilient-storage";
import { storageKey } from "./channel";

const preferences = createResilientStorage();

function drawerKey() {
  return storageKey("x3:drawer-open");
}

export function readDrawerOpen(): boolean {
  try {
    return preferences.read(drawerKey(), window.sessionStorage) === "1";
  } catch {
    return preferences.read(drawerKey()) === "1";
  }
}

export function writeDrawerOpen(open: boolean): boolean {
  const value = open ? "1" : "0";

  try {
    return preferences.write(drawerKey(), value, window.sessionStorage);
  } catch {
    return preferences.write(drawerKey(), value);
  }
}
