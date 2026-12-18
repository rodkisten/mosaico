import { hasMosaicoCredential } from "./mosaico-client";
import { upsertRemoteSmartListRun } from "./smart-list-remote";

export interface SmartListRun {
  id?: string;
  ruleId: string;
  at: number;
  status: string;
  added: number;
  removed: number;
  error?: string;
}

function key(owner: string) {
  return "x3:smart-list-history:" + owner;
}

export function readSmartListHistory(owner: string): SmartListRun[] {
  return JSON.parse(localStorage.getItem(key(owner)) ?? "[]");
}

export function recordSmartListRun(owner: string, run: SmartListRun) {
  const history = readSmartListHistory(owner);
  if (run.id)
    localStorage.setItem(outboxKey(owner, run.id), JSON.stringify(run));
  localStorage.setItem(
    key(owner),
    JSON.stringify(
      [run, ...history.filter((item) => !run.id || item.id !== run.id)].slice(
        0,
        100,
      ),
    ),
  );
}

function outboxKey(owner: string, id: string) {
  return "x3:smart-list-outbox:" + owner + ":" + id;
}

export async function flushSmartListHistory(owner: string) {
  if (!(await hasMosaicoCredential(owner))) return;
  const prefix = outboxKey(owner, "");
  const keys = Object.keys(localStorage).filter((key) =>
    key.startsWith(prefix),
  );
  for (const key of keys.slice(0, 20)) {
    const raw = localStorage.getItem(key);
    if (!raw) continue;
    const run = JSON.parse(raw) as SmartListRun;
    await upsertRemoteSmartListRun(owner, run);
    if (localStorage.getItem(key) === raw) localStorage.removeItem(key);
  }
}
