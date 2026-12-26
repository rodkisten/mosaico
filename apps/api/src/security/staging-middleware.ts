import { createMiddleware } from "hono/factory";
import { validAccountId } from "./account-policy";
import { authorizeAccount } from "./account-repository";
import {
  authenticateCredentialIdentity,
  type CredentialIdentity,
} from "./credential-identity";

export type StagingSecurityEnv = {
  Bindings: {
    DB: D1Database;
  };
  Variables: {
    identity: CredentialIdentity;
  };
};

export const requireStagingIdentity = createMiddleware<StagingSecurityEnv>(
  async (c, next) => {
    c.header("Cache-Control", "no-store");

    const identity = await authenticateCredentialIdentity(
      c.env.DB,
      c.req.header("Authorization"),
    );

    if (!identity) {
      return c.json({ error: "UNAUTHORIZED" }, 401);
    }

    const account = c.req.param("account");

    if (!validAccountId(account)) {
      return c.json({ error: "INVALID_ACCOUNT" }, 400);
    }

    if (!(await authorizeAccount(c.env.DB, identity, account, "write"))) {
      return c.json({ error: "FORBIDDEN" }, 403);
    }

    c.set("identity", identity);
    await next();
  },
);
