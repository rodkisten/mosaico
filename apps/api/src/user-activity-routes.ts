import type { Hono, MiddlewareHandler } from "hono";
import { z } from "zod";
import {
  MAX_ACTIVITY_AUTHORS,
  readUserActivity,
} from "./user-activity-repository";

type Bindings = {
  DB: D1Database;
  LISTS_API_TOKEN?: string;
};

const numericId = z.string().regex(/^\d{1,30}$/);

const batchSchema = z
  .object({
    authorIds: z.array(numericId).max(MAX_ACTIVITY_AUTHORS),
  })
  .strict();

export function registerUserActivity(
  app: Hono<{ Bindings: Bindings }>,
  authenticate: MiddlewareHandler<{ Bindings: Bindings }>,
): void {
  app.post("/activity/:account/users/batch", authenticate, async (c) => {
    c.header("Cache-Control", "no-store");

    const account = numericId.safeParse(c.req.param("account"));

    const body = batchSchema.safeParse(await c.req.json().catch(() => null));

    if (!account.success || !body.success) {
      return c.json({ error: "INVALID_ACTIVITY_REQUEST" }, 400);
    }

    const users = await readUserActivity(
      c.env.DB,
      account.data,
      body.data.authorIds,
    );

    return c.json({
      accountId: account.data,
      scope: "smart-capture",
      observedAt: Date.now(),
      users,
    });
  });
}
