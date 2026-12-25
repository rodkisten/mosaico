import { createMiddleware } from "hono/factory";
import { authenticateCredential, authorizeAccount } from "./account-repository";
import {
  validAccountId,
  type AccountPermission,
  type AccountPrincipal,
} from "./account-policy";

export type AccountSecurityEnv = {
  Bindings: {
    DB: D1Database;
  };
  Variables: {
    principal: AccountPrincipal;
  };
};

export const requirePrincipal = createMiddleware<AccountSecurityEnv>(
  async (c, next) => {
    c.header("Cache-Control", "no-store");

    const principal = await authenticateCredential(
      c.env.DB,
      c.req.header("Authorization"),
    );

    if (!principal) {
      return c.json({ error: "UNAUTHORIZED" }, 401);
    }

    c.set("principal", principal);
    await next();
  },
);

export function requireAccount(permission: AccountPermission) {
  return createMiddleware<AccountSecurityEnv>(async (c, next) => {
    const principal = c.get("principal");
    const account = c.req.param("account");

    if (!principal) {
      return c.json({ error: "UNAUTHORIZED" }, 401);
    }

    if (!validAccountId(account)) {
      return c.json({ error: "INVALID_ACCOUNT" }, 400);
    }

    const allowed = await authorizeAccount(
      c.env.DB,
      principal,
      account,
      permission,
    );

    if (!allowed) {
      return c.json({ error: "FORBIDDEN" }, 403);
    }

    await next();
  });
}
