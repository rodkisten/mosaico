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
  localStorage.setItem(
    key(owner),
    JSON.stringify([run, ...history.filter((item) => !run.id || item.id !== run.id)].slice(0, 100)),
  );
}
