import { mosaicoPages, mosaicoRequest } from "./mosaico-client";

type CreatedOperation = {
  id: string;
  status: "pending" | "running" | "complete" | "failed";
};

type ClaimedOperation = CreatedOperation & {
  lease_token?: string;
  payload?: string;
};

export type SmartListRemoteOperation = {
  id: string;
  lease: string;
  sourceListId: string;
  userIds: string[];
};

export type RemoteOperationRow = {
  id: string;
  payload: string;
  status: "pending" | "running" | "complete" | "failed";
  detail?: string | null;
  completed_count?: number;
  failed_count?: number;
  cooldown_until?: number | null;
};

export async function fetchRemoteOperationQueue(owner: string) {
  return mosaicoPages<RemoteOperationRow>(owner, "/operations");
}

export async function createSmartListRemoteOperation(
  owner: string,
  sourceListId: string,
  targetListId: string,
  userIds: string[],
): Promise<SmartListRemoteOperation> {
  const unique = [...new Set(userIds)];
  if (!unique.length || unique.length > 80) {
    throw Error("Lote remoto inválido");
  }

  const created = await mosaicoRequest<CreatedOperation>(
    owner,
    "POST",
    "/operations",
    {
      sourceListId,
      targetListId,
      userIds: unique,
      accountId: owner,
      requestId: crypto.randomUUID(),
    },
  );

  const claimed = await mosaicoRequest<ClaimedOperation>(
    owner,
    "POST",
    "/operations/" + created.id + "/claim",
    { provider: "x3", accountId: owner },
  );
  if (!claimed.lease_token) throw Error("Operação remota sem lease");

  return {
    id: claimed.id,
    lease: claimed.lease_token,
    sourceListId,
    userIds: unique,
  };
}

export async function renewSmartListRemoteOperation(
  owner: string,
  operation: SmartListRemoteOperation,
) {
  try {
    const claimed = await mosaicoRequest<ClaimedOperation>(
      owner,
      "POST",
      "/operations/" + operation.id + "/claim",
      { provider: "x3", accountId: owner },
    );
    return claimed.lease_token
      ? { ...operation, lease: claimed.lease_token }
      : operation;
  } catch {
    return operation;
  }
}

export async function checkpointSmartListRemoteMember(
  owner: string,
  operation: SmartListRemoteOperation,
  userId: string,
) {
  try {
    await mosaicoRequest(
      owner,
      "POST",
      "/operations/" + operation.id + "/members/" + userId,
      { status: "complete" },
      operation.lease,
    );
  } catch {
    // The local X mutation is authoritative for this run. If the remote
    // checkpoint is unavailable, the operation remains resumable by its lease.
  }
}

export async function resumeRemoteOperation(
  owner: string,
  operationId: string,
) {
  return mosaicoRequest<{ accepted: boolean; status: string }>(
    owner,
    "POST",
    "/operations/" + operationId + "/resume",
    { accountId: owner },
  );
}

export async function cancelRemoteOperation(
  owner: string,
  operationId: string,
) {
  return mosaicoRequest<{ accepted: boolean; status: string }>(
    owner,
    "POST",
    "/operations/" + operationId + "/cancel",
    { accountId: owner },
  );
}

export async function finishSmartListRemoteOperation(
  owner: string,
  operation: SmartListRemoteOperation,
  complete: boolean,
) {
  try {
    await mosaicoRequest(
      owner,
      "POST",
      "/operations/" + operation.id + "/result",
      {
        status: complete ? "complete" : "failed",
        retry: !complete,
        detail: complete ? undefined : "X3 local worker interrupted",
      },
      operation.lease,
    );
    return true;
  } catch {
    return false;
  }
}
