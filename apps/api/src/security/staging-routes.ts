import { Hono } from "hono";
import { z } from "zod";
import {
  requireStagingIdentity,
  type StagingSecurityEnv,
} from "./staging-middleware";
import { createCredentialStagingSession } from "./credential-staging-session";
import { appendCredentialStagingPage } from "./credential-staging-page";
import { finalizeCredentialStagingSession } from "./credential-staging-finalizer";
import { readCredentialStagingProgress } from "./credential-staging-progress";
import { cancelCredentialStagingSession } from "./credential-staging-cancel";
import { readStagingBody } from "./staging-http-body";

const createSchema = z
  .object({
    expectedRevision: z
      .number()
      .int()
      .min(0)
      .max(Number.MAX_SAFE_INTEGER - 1),
  })
  .strict();

const ingestionSchema = z.uuid();

const base = "/accounts/:account/ingestions";

export const stagingRoutes = new Hono<StagingSecurityEnv>();

stagingRoutes.use("/accounts/:account/*", requireStagingIdentity);

stagingRoutes.post("/accounts/:account/lists/:listId/ingestions", async (c) => {
  const body = createSchema.safeParse(await readStagingBody(c.req.raw));

  if (!body.success) {
    return c.json({ error: "INVALID_REQUEST" }, 400);
  }

  const session = await createCredentialStagingSession(
    c.env.DB,
    c.get("identity"),
    c.req.param("account"),
    c.req.param("listId"),
    body.data.expectedRevision,
  );

  if (!session) {
    return c.json({ error: "INGESTION_REJECTED" }, 409);
  }

  return c.json(session, 201);
});

stagingRoutes.get(`${base}/:ingestionId`, async (c) => {
  const id = ingestionSchema.safeParse(c.req.param("ingestionId"));

  if (!id.success) {
    return c.json({ error: "INVALID_INGESTION" }, 400);
  }

  const progress = await readCredentialStagingProgress(
    c.env.DB,
    c.get("identity"),
    c.req.param("account"),
    id.data,
  );

  if (!progress) {
    return c.json({ error: "NOT_FOUND" }, 404);
  }

  return c.json(progress);
});

stagingRoutes.post(`${base}/:ingestionId/pages`, async (c) => {
  const id = ingestionSchema.safeParse(c.req.param("ingestionId"));

  if (!id.success) {
    return c.json({ error: "INVALID_INGESTION" }, 400);
  }

  const result = await appendCredentialStagingPage(
    c.env.DB,
    c.get("identity"),
    c.req.param("account"),
    id.data,
    await readStagingBody(c.req.raw),
  );

  if (result.status === "invalid") {
    return c.json(result, 400);
  }

  if (result.status === "rejected") {
    return c.json(result, 409);
  }

  return c.json(result);
});

stagingRoutes.post(`${base}/:ingestionId/finalize`, async (c) => {
  const id = ingestionSchema.safeParse(c.req.param("ingestionId"));

  if (!id.success) {
    return c.json({ error: "INVALID_INGESTION" }, 400);
  }

  const result = await finalizeCredentialStagingSession(
    c.env.DB,
    c.get("identity"),
    c.req.param("account"),
    id.data,
  );

  if (result.status !== "published") {
    return c.json(result, 409);
  }

  return c.json(result);
});

stagingRoutes.post(`${base}/:ingestionId/cancel`, async (c) => {
  const id = ingestionSchema.safeParse(c.req.param("ingestionId"));

  if (!id.success) {
    return c.json({ error: "INVALID_INGESTION" }, 400);
  }

  const cancelled = await cancelCredentialStagingSession(
    c.env.DB,
    c.get("identity"),
    c.req.param("account"),
    id.data,
  );

  if (!cancelled) {
    return c.json({ error: "INGESTION_REJECTED" }, 409);
  }

  return c.json({ cancelled: true });
});
