import { Hono } from "hono";
import { z } from "zod";
import { requireAccount, type AccountSecurityEnv } from "./account-middleware";
import { validAccountId } from "./account-policy";
import { updateAccountListPreferences } from "./private-list-repository";

const preferencesSchema = z
  .object({
    following: z.boolean().optional(),
    pinned: z.boolean().optional(),
  })
  .strict()
  .refine(
    (value) => value.following !== undefined || value.pinned !== undefined,
  );

export const accountListPreferenceRoutes = new Hono<AccountSecurityEnv>();

accountListPreferenceRoutes.patch(
  "/accounts/:account/lists/:listId/preferences",
  requireAccount("write"),
  async (c) => {
    const account = c.req.param("account");
    const listId = c.req.param("listId");

    const parsed = preferencesSchema.safeParse(
      await c.req.json().catch(() => null),
    );

    if (!validAccountId(listId) || !parsed.success) {
      return c.json({ error: "INVALID_INPUT" }, 400);
    }

    const updated = await updateAccountListPreferences(
      c.env.DB,
      account,
      listId,
      parsed.data.following,
      parsed.data.pinned,
    );

    if (!updated) {
      return c.json({ error: "NOT_FOUND" }, 404);
    }

    return c.json({ updated: true });
  },
);
