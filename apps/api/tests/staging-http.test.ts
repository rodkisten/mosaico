import { describe, expect, it } from "vitest";
import {
  MAX_STAGING_HTTP_BYTES,
  readStagingBody,
} from "../src/security/staging-http-body";
import { stagingRoutes } from "../src/security/staging-routes";

const account = "100";
const id = "00000000-0000-4000-8000-000000000001";

function body(value: string) {
  return new Request("https://local.test", {
    method: "POST",
    body: value,
  });
}

describe("staging HTTP body", () => {
  it("accepts bounded JSON", async () => {
    expect(await readStagingBody(body('{"expectedRevision":0}'))).toEqual({
      expectedRevision: 0,
    });
  });

  it("rejects malformed JSON", async () => {
    expect(await readStagingBody(body("{"))).toBeNull();
  });

  it("rejects oversized bodies", async () => {
    expect(
      await readStagingBody(
        body(JSON.stringify("x".repeat(MAX_STAGING_HTTP_BYTES))),
      ),
    ).toBeNull();
  });

  it("rejects missing bodies", async () => {
    expect(await readStagingBody(new Request("https://local.test"))).toBeNull();
  });
});

describe("staging HTTP authentication", () => {
  const base = `/accounts/${account}/ingestions/${id}`;

  const routes = [
    ["POST", `/accounts/${account}/lists/10/ingestions`],
    ["GET", base],
    ["POST", `${base}/pages`],
    ["POST", `${base}/finalize`],
    ["POST", `${base}/cancel`],
  ];

  it.each(routes)("denies anonymous %s %s", async (method, path) => {
    const response = await stagingRoutes.request(
      path,
      { method },
      { DB: {} as D1Database },
    );

    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
});
