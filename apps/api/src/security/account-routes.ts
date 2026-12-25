import { accountListPreferenceRoutes } from "./account-list-preference-routes";
import { accountListRoutes } from "./account-list-routes";
import { Hono } from "hono";
import { z } from "zod";
import {
  requireAccount,
  requirePrincipal,
  type AccountSecurityEnv,
} from "./account-middleware";
import { authorizedAccounts } from "./account-repository";
import {
  MAX_ACTIVITY_AUTHORS,
  readUserActivity,
} from "../user-activity-repository";

const activitySchema = z
  .object({
    authorIds: z
      .array(z.string().regex(/^\d{1,30}$/))
      .max(MAX_ACTIVITY_AUTHORS),
  })
  .strict();

export const accountRoutes = new Hono<AccountSecurityEnv>();

accountRoutes.use("*", requirePrincipal);
accountRoutes.route("/", accountListRoutes);
accountRoutes.route("/", accountListPreferenceRoutes);

accountRoutes.get("/session", async (c) => {
  const principal = c.get("principal");

  return c.json({
    principalId: principal.id,
    accounts: await authorizedAccounts(c.env.DB, principal),
  });
});

accountRoutes.post(
  "/accounts/:account/activity/users/batch",
  requireAccount("read"),
  async (c) => {
    const body = activitySchema.safeParse(await c.req.json().catch(() => null));

    if (!body.success) {
      return c.json({ error: "INVALID_ACTIVITY_REQUEST" }, 400);
    }

    const accountId = c.req.param("account");

    const users = await readUserActivity(
      c.env.DB,
      accountId,
      body.data.authorIds,
    );

    return c.json({
      accountId,
      scope: "smart-capture",
      observedAt: Date.now(),
      users,
    });
  },
);
