export type AccountPermission = "read" | "write" | "admin";

export interface AccountPrincipal {
  id: string;
}

const permissionRank: Record<AccountPermission, number> = {
  read: 1,
  write: 2,
  admin: 3,
};

export function validAccountId(value: unknown): value is string {
  return typeof value === "string" && /^\d{1,30}$/.test(value);
}

export function validPermission(value: unknown): value is AccountPermission {
  return value === "read" || value === "write" || value === "admin";
}

export function permits(
  granted: unknown,
  required: AccountPermission,
): boolean {
  return (
    validPermission(granted) &&
    validPermission(required) &&
    permissionRank[granted] >= permissionRank[required]
  );
}
