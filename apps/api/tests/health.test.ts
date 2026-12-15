import { describe, expect, it } from "vitest";
import app from "../src/index";

const bindings = (fail = false) => ({
  ENVIRONMENT: "development",
  DB: {
    prepare: () => ({
      first: async () => {
        if (fail) throw new Error("private diagnostic");
        return { "1": 1 };
      },
    }),
  } as unknown as D1Database,
});

describe("health", () => {
  it("reports database readiness", async () => {
    const res = await app.request("/health", {}, bindings());
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "ok", database: "ok" });
  });
  it("does not expose database errors", async () => {
    const res = await app.request("/health", {}, bindings(true));
    expect(res.status).toBe(503);
    expect(await res.text()).not.toContain("private diagnostic");
  });
  it("rejects unknown routes", async () => {
    expect((await app.request("/v1/preferences", {}, bindings())).status).toBe(
      404,
    );
  });
});
