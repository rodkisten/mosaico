import { hasMosaicoCredential, mosaicoRequest } from "./mosaico-client";
import {
  blockSmartList,
  readSmartListConflict,
  smartListConfiguration,
  smartListSyncDecision,
} from "./smart-list-conflict";
import {
  fetchRemoteSmartLists,
  upsertRemoteSmartList,
} from "./smart-list-remote";
import { readSmartLists, updateSmartLists } from "./smart-list-store";

export async function syncSmartListRules(owner: string) {
  if (!(await hasMosaicoCredential(owner))) return;

  const remote = await fetchRemoteSmartLists(owner);
  const local = readSmartLists(owner);
  const key = "x3:smart-list-revisions:" + owner;
  const revisions = JSON.parse(localStorage.getItem(key) ?? "{}") as Record<
    string,
    number
  >;

  const persist = () => localStorage.setItem(key, JSON.stringify(revisions));

  for (const [id, revision] of Object.entries(revisions)) {
    if (local.some((rule) => rule.id === id)) continue;
    if (readSmartListConflict(owner, id)) continue;

    const deleted = localStorage.getItem(`x3:smart-list-delete:${owner}:${id}`);

    if (deleted !== "1") continue;

    const current = remote.find((rule) => rule.id === id);
    if (!current) continue;

    if (current.revision !== revision || current.enabled) {
      blockSmartList(owner, id, "revision");
      continue;
    }

    await mosaicoRequest(owner, "POST", `/smart-lists/${owner}/${id}/delete`, {
      revision,
    });
  }

  for (const item of remote) {
    if (local.some((rule) => rule.id === item.id)) continue;

    if (
      localStorage.getItem(`x3:smart-list-delete:${owner}:${item.id}`) === "1"
    ) {
      continue;
    }

    await updateSmartLists(owner, (rules) => {
      if (rules.some((rule) => rule.id === item.id)) {
        return rules;
      }

      blockSmartList(owner, item.id, "recovered");

      const { revision: _revision, ...rule } = item;

      return [
        ...rules,
        {
          ...rule,
          enabled: false,
          allowRemovals: false,
        },
      ];
    });

    revisions[item.id] = item.revision;
    persist();
  }

  for (const rule of local) {
    const current = remote.find((item) => item.id === rule.id);

    const latest = readSmartLists(owner).find((item) => item.id === rule.id);

    if (
      !latest ||
      smartListConfiguration(latest) !== smartListConfiguration(rule)
    ) {
      continue;
    }

    const decision = smartListSyncDecision(
      latest,
      current,
      revisions[rule.id],
      Boolean(readSmartListConflict(owner, rule.id)),
    );

    if (decision === "blocked") continue;

    if (decision === "unchanged" && current) {
      revisions[rule.id] = current.revision;
      persist();
      continue;
    }

    if (decision === "conflict" || decision === "missing") {
      blockSmartList(
        owner,
        rule.id,
        decision === "missing" ? "missing" : "revision",
      );
      continue;
    }

    const result = await upsertRemoteSmartList(
      owner,
      latest,
      current?.revision ?? 0,
    );

    revisions[rule.id] = result.revision;
    persist();
  }
}
