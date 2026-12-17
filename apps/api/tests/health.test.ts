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
  it("requires a configured token for protected routes", async () => {
    expect((await app.request("/v1/lists", {}, bindings())).status).toBe(503);
  });
  it("rejects missing credentials even with a short configured token", async () => {
    expect(
      (
        await app.request(
          "/v1/lists",
          {},
          { ...bindings(), LISTS_API_TOKEN: "test1234" },
        )
      ).status,
    ).toBe(401);
  });
  it("rejects unknown routes", async () => {
    expect((await app.request("/v1/preferences", {}, bindings())).status).toBe(
      404,
    );
  });
});
