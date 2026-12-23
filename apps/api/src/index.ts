import { handleCaptureRelaySchedule } from "./capture-relay-scheduled";
import { Hono } from "hono";
import { z } from "zod";
import lists from "./lists";
import relay, { type RelayBindings } from "./relay";

type Bindings = RelayBindings & {
  DB: D1Database;
  ENVIRONMENT: string;
  CAPTURE_RELAY_CONSUMER?: string;
  LISTS_API_TOKEN?: string;
};
const app = new Hono<{ Bindings: Bindings }>();
const environment = z.enum(["production", "development"]);

app.get("/health", async (c) => {
  c.header("Cache-Control", "no-store");
  const env = environment.safeParse(c.env.ENVIRONMENT);
  if (!env.success) return c.json({ status: "unavailable" }, 503);
  try {
    await c.env.DB.prepare("SELECT 1").first();
    return c.json({
      service: "mosaico",
      environment: env.data,
      status: "ok",
      database: "ok",
    });
  } catch {
    return c.json({ service: "mosaico", status: "unavailable" }, 503);
  }
});

app.route("/v1", lists);
app.route("/v1/relay", relay);

app.notFound((c) => c.json({ error: { code: "NOT_FOUND" } }, 404));
app.onError((_error, c) => c.json({ error: { code: "INTERNAL_ERROR" } }, 500));

export default Object.assign(app, {
  async scheduled(
    controller: ScheduledController,
    env: Bindings,
    ctx: ExecutionContext,
  ) {
    ctx.waitUntil(
      handleCaptureRelaySchedule(controller.cron, env)
        .then((result) => {
          console.info(
            JSON.stringify({
              feature: "capture-relay",
              event: "scheduled-tick",
              result,
            }),
          );
        })
        .catch(() => {
          console.error(
            JSON.stringify({
              feature: "capture-relay",
              event: "scheduled-tick",
              code: "SCHEDULE_FAILED",
            }),
          );
        }),
    );
  },
});
