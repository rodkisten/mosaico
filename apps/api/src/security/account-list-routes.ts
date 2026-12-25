import { readPrivateSnapshot } from "./private-list-repository";
import { Hono } from "hono";
import { requireAccount, type AccountSecurityEnv } from "./account-middleware";
import { validAccountId } from "./account-policy";
import {
  readAccountLists,
  readAccountListMembers,
} from "./account-list-repository";
import { hasAccountList } from "./resource-repository";

export const accountListRoutes = new Hono<AccountSecurityEnv>();

accountListRoutes.get(
  "/accounts/:account/lists",
  requireAccount("read"),
  async (c) => {
    const after = c.req.query("after") ?? "";

    if (after && !validAccountId(after)) {
      return c.json({ error: "INVALID_CURSOR" }, 400);
    }

    return c.json(
      await readAccountLists(c.env.DB, c.req.param("account"), after),
    );
  },
);

accountListRoutes.get(
  "/accounts/:account/lists/:listId/members",
  requireAccount("read"),
  async (c) => {
    const account = c.req.param("account");
    const listId = c.req.param("listId");
    const after = c.req.query("after") ?? "";

    if (!validAccountId(listId) || (after && !validAccountId(after))) {
      return c.json({ error: "INVALID_INPUT" }, 400);
    }

    const allowed = await hasAccountList(c.env.DB, account, listId);

    if (!allowed) {
      return c.json({ error: "NOT_FOUND" }, 404);
    }
    const snapshot = await readPrivateSnapshot(c.env.DB, account, listId);

    if (!snapshot) {
      return c.json({ error: "SNAPSHOT_UNAVAILABLE" }, 409);
    }

    return c.json(
      await readAccountListMembers(c.env.DB, account, listId, after),
    );
  },
);
