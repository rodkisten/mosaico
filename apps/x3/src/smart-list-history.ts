import { flushSmartListEntries, smartListError } from "./smart-list-progress";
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
  if (run.error) {
    run = { ...run, error: smartListError(run.error) };
  }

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
  const failures = await flushSmartListEntries(
    keys.slice(0, 20),
    (key) => localStorage.getItem(key),
    async (raw) => {
      const run = JSON.parse(raw) as SmartListRun;
      await upsertRemoteSmartListRun(owner, run);
    },
    (key) => localStorage.removeItem(key),
  );

  if (failures.length) {
    throw Error(
      `${failures.length} registros pendentes: ${smartListError(failures[0])}`,
    );
  }
}
