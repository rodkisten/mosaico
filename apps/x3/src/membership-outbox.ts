export type MembershipOperation = {
  operationId: string;
  account: string;
  handle: string;
  userId: string;
  listId: string;
  selected: boolean;
  createdAt: number;
  attempts: number;
  nextAt: number;
  lastError?: string;
};

export function validMembershipOperation(
  value: unknown,
): value is MembershipOperation {
  if (!value || typeof value !== "object") {
    return false;
  }

  const row = value as Partial<MembershipOperation>;

  return (
    typeof row.operationId === "string" &&
    row.operationId.length > 0 &&
    typeof row.account === "string" &&
    /^\d+$/.test(row.account) &&
    typeof row.handle === "string" &&
    /^[a-z0-9_]{1,15}$/i.test(row.handle) &&
    typeof row.userId === "string" &&
    /^\d+$/.test(row.userId) &&
    typeof row.listId === "string" &&
    /^\d+$/.test(row.listId) &&
    typeof row.selected === "boolean" &&
    typeof row.createdAt === "number" &&
    Number.isSafeInteger(row.createdAt) &&
    row.createdAt > 0 &&
    typeof row.attempts === "number" &&
    Number.isSafeInteger(row.attempts) &&
    row.attempts >= 0 &&
    typeof row.nextAt === "number" &&
    Number.isSafeInteger(row.nextAt) &&
    row.nextAt >= 0 &&
    (row.lastError === undefined || typeof row.lastError === "string")
  );
}

export function normalizeMembershipOutbox(
  value: unknown,
  account: string,
): MembershipOperation[] {
  if (!Array.isArray(value)) return [];

  const rows = new Map<string, MembershipOperation>();

  for (const row of value) {
    if (validMembershipOperation(row) && row.account === account) {
      rows.set(row.operationId, row);
    }
  }

  return [...rows.values()];
}

export function enqueueMembershipOperation(
  rows: readonly MembershipOperation[],
  operation: MembershipOperation,
): MembershipOperation[] {
  if (!validMembershipOperation(operation)) {
    throw Error("Operação de membership inválida");
  }

  if (rows.some((row) => row.operationId === operation.operationId)) {
    return [...rows];
  }

  const duplicate = rows.find(
    (row) =>
      row.account === operation.account &&
      row.userId === operation.userId &&
      row.listId === operation.listId,
  );

  if (duplicate) {
    if (duplicate.selected !== operation.selected) {
      throw Error("Destino possui operação pendente");
    }

    return [...rows];
  }

  return [...rows, operation];
}

export function acknowledgeMembershipOperation(
  rows: readonly MembershipOperation[],
  operationId: string,
): MembershipOperation[] {
  return rows.filter((row) => row.operationId !== operationId);
}

export function deferMembershipOperation(
  rows: readonly MembershipOperation[],
  operationId: string,
  now: number,
  cooldownUntil = 0,
  error = "Operação não confirmada",
): MembershipOperation[] {
  return rows.map((row) => {
    if (row.operationId !== operationId) {
      return row;
    }

    const attempts = Math.min(row.attempts + 1, Number.MAX_SAFE_INTEGER);

    const delay = Math.min(900_000, 5_000 * 2 ** Math.min(attempts - 1, 8));

    return {
      ...row,
      attempts,
      nextAt: Math.max(now + delay, cooldownUntil, row.nextAt),
      lastError: error.slice(0, 240),
    };
  });
}

export function dueMembershipOperations(
  rows: readonly MembershipOperation[],
  account: string,
  now: number,
): MembershipOperation[] {
  return rows
    .filter((row) => row.account === account && row.nextAt <= now)
    .sort(
      (a, b) =>
        a.createdAt - b.createdAt || a.operationId.localeCompare(b.operationId),
    );
}
