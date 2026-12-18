import { mosaicoRequest } from "./mosaico-client";
import type { SmartListSchedule } from "./smart-list-store";
import type { SmartListRun } from "./smart-list-history";

export type RemoteSmartList = SmartListSchedule & { revision: number };

export function fetchRemoteSmartLists(owner: string) {
  return mosaicoRequest<RemoteSmartList[]>(
    owner,
    "GET",
    "/smart-lists/" + owner,
  );
}

export function upsertRemoteSmartList(
  owner: string,
  rule: SmartListSchedule,
  revision: number,
) {
  return mosaicoRequest<{ revision: number }>(
    owner,
    "PUT",
    "/smart-lists/" + owner + "/" + rule.id,
    { ...rule, revision },
  );
}

export function fetchRemoteSmartListRuns(owner: string) {
  return mosaicoRequest<SmartListRun[]>(
    owner,
    "GET",
    "/smart-lists/" + owner + "/runs",
  );
}

export function upsertRemoteSmartListRun(owner: string, run: SmartListRun) {
  if (!run.id) throw Error("Execução sem identificador");
  return mosaicoRequest<{ accepted: boolean }>(
    owner,
    "PUT",
    "/smart-lists/" + owner + "/runs/" + run.id,
    run,
  );
}
