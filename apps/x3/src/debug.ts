export type Entry = {
  time: string;
  feature: string;
  status: string;
  query: string;
  detail: string;
  count: number;
};
const entries: Entry[] = [];
export function debug(
  feature: string,
  status: string,
  query: string,
  detail = "",
) {
  const safe = detail
    .replace(/(?:Bearer\s+|ct0=)[^\s;]+/gi, "[redacted]")
    .slice(0, 500);
  const last = entries[0];
  const same =
    last &&
    last.feature === feature &&
    last.status === status &&
    last.query === query &&
    last.detail === safe;
  if (same) {
    last.count++;
    last.time = new Date().toISOString();
    return;
  }
  entries.unshift({
    time: new Date().toISOString(),
    feature,
    status,
    query,
    detail: safe,
    count: 1,
  });
  if (entries.length > 250) entries.pop();
}
export const snapshot = () => entries.map((e) => ({ ...e }));
export const clearDebug = () => {
  entries.length = 0;
};
export function scan(root: ParentNode, feature: string, selector: string) {
  try {
    const nodes = Array.from(root.querySelectorAll(selector));
    // Routine DOM scans are not operation diagnostics.
    return nodes;
  } catch (e) {
    debug(feature, "error", selector, String(e));
    return [];
  }
}
export function guarded(feature: string, action: () => void) {
  try {
    action();
  } catch (e) {
    debug(feature, "error", "reconcile", String(e));
  }
}
export function installDebug() {
  window.addEventListener("error", (e) =>
    debug("global", "error", "window.error", e.message),
  );
  window.addEventListener("unhandledrejection", (e) =>
    debug("global", "error", "unhandledrejection", String(e.reason)),
  );
}
