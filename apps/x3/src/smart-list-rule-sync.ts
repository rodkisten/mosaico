import { mosaicoRequest } from "./mosaico-client";
import { hasMosaicoCredential } from "./mosaico-client";
import {
  fetchRemoteSmartLists,
  upsertRemoteSmartList,
} from "./smart-list-remote";
import {
  readSmartLists,
  updateSmartLists,
  type SmartListSchedule,
} from "./smart-list-store";

function configuration(rule: SmartListSchedule) {
  return JSON.stringify([
    rule.targetId,
    [...rule.sourceIds].sort(),
    rule.enabled,
    rule.allowRemovals,
    rule.intervalMs,
  ]);
}

export async function syncSmartListRules(owner: string) {
  if (!(await hasMosaicoCredential(owner))) return;
  const remote = await fetchRemoteSmartLists(owner);
  const local = readSmartLists(owner);
  const key = "x3:smart-list-revisions:" + owner;
  const revisions = JSON.parse(localStorage.getItem(key) ?? "{}") as Record<
    string,
    number
  >;
  for (const [id, revision] of Object.entries(revisions)) {
    if (local.some((rule) => rule.id === id)) continue;
    if (
      localStorage.getItem("x3:smart-list-delete:" + owner + ":" + id) !== "1"
    )
      continue;
    const current = remote.find((rule) => rule.id === id);
    if (!current) continue;
    if (current.revision !== revision || current.enabled) {
      throw Error("Exclusão em conflito: " + id);
    }
    await mosaicoRequest(
      owner,
      "POST",
      "/smart-lists/" + owner + "/" + id + "/delete",
      { revision },
    );
  }
  // Recover only previously unseen rules, paused until explicitly reviewed.
  const missing = remote.filter(
    (item) =>
      !local.some((rule) => rule.id === item.id) &&
      localStorage.getItem("x3:smart-list-delete:" + owner + ":" + item.id) !==
        "1",
  );
  if (missing.length) {
    await updateSmartLists(owner, (rules) => [
      ...rules,
      ...missing
        .filter((item) => !rules.some((rule) => rule.id === item.id))
        .map(({ revision: _revision, ...rule }) => ({
          ...rule,
          enabled: false,
          allowRemovals: false,
        })),
    ]);
    for (const item of missing) revisions[item.id] = item.revision;
    localStorage.setItem(key, JSON.stringify(revisions));
  }
  for (const rule of local) {
    const current = remote.find((item) => item.id === rule.id);
    if (current && configuration(current) === configuration(rule)) {
      revisions[rule.id] = current.revision;
      continue;
    }
    if (current && revisions[rule.id] !== current.revision) {
      await updateSmartLists(owner, (rules) =>
        rules.map((item) =>
          item.id === rule.id ? { ...item, enabled: false } : item,
        ),
      );
      throw Error("Conflito de regra Smart List: " + rule.id);
    }
    if (!current && revisions[rule.id]) {
      throw Error("Regra remota ausente: " + rule.id);
    }
    const result = await upsertRemoteSmartList(
      owner,
      rule,
      current?.revision ?? 0,
    );
    revisions[rule.id] = result.revision;
    localStorage.setItem(key, JSON.stringify(revisions));
  }
  localStorage.setItem(key, JSON.stringify(revisions));
}
