import { expect } from "vitest";
import app from "../src/index";
import { createDatabase } from "./sqlite-d1";

export function fixture() {
  const { sqlite, database } = createDatabase();

  sqlite.exec(`
    INSERT INTO lists(id,name,owner_id,updated_at)
    VALUES ('100','Source','900',1),
           ('200','Target','900',1);

    INSERT INTO members(list_id,user_id,profile,joined_at)
    VALUES (
      '100','300',
      '{"id":"300","username":"original"}',1
    );
  `);

  async function request(
    path: string,
    method = "GET",
    body?: unknown,
    lease?: string,
  ) {
    const headers = new Headers({
      Authorization: "Bearer test1234",
      "Content-Type": "application/json",
    });

    if (lease) {
      headers.set("X-Operation-Lease", lease);
    }

    return app.request(
      `/v1${path}`,
      {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      {
        DB: database,
        ENVIRONMENT: "development",
        LISTS_API_TOKEN: "test1234",
      },
    );
  }

  async function operation() {
    const response = await request("/operations", "POST", {
      sourceListId: "100",
      targetListId: "200",
      userIds: ["300", "300", "400"],
    });

    expect(response.status).toBe(202);

    const result = (await response.json()) as {
      id: string;
    };

    return `/operations/${result.id}`;
  }

  async function claim(path: string) {
    const response = await request(`${path}/claim`, "POST");

    expect(response.status).toBe(200);

    return (await response.json()) as {
      id: string;
      lease_token: string;
      attempts: number;
      payload: string;
    };
  }

  return { sqlite, request, operation, claim };
}
