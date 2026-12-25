import { describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import { accountRoutes } from "../src/security/account-routes";
import {
  requireAccount,
  requirePrincipal,
  type AccountSecurityEnv,
} from "../src/security/account-middleware";
import { generateCredential } from "../src/security/account-credential";
import {
  authenticateCredential,
  authorizeAccount,
  authorizedAccounts,
} from "../src/security/account-repository";
import { readUserActivity } from "../src/user-activity-repository";

vi.mock("../src/security/account-repository", () => ({
  authenticateCredential: vi.fn(),
  authorizeAccount: vi.fn(),
  authorizedAccounts: vi.fn(),
}));

vi.mock("../src/user-activity-repository", () => ({
  MAX_ACTIVITY_AUTHORS: 50,
  readUserActivity: vi.fn(),
}));

const token = generateCredential();
const db = {} as D1Database;

const principal = { id: "operator-a" };

function setup() {
  vi.resetAllMocks();

  vi.mocked(authenticateCredential).mockImplementation(async (_db, header) =>
    header === "Bearer " + token ? principal : null,
  );

  vi.mocked(authorizeAccount).mockImplementation(
    async (_db, actor, account, permission) =>
      actor.id === principal.id && account === "100" && permission === "read",
  );

  vi.mocked(authorizedAccounts).mockResolvedValue(["100"]);

  vi.mocked(readUserActivity).mockResolvedValue({});

  return new Hono<AccountSecurityEnv>().route("/v2", accountRoutes);
}

function activity(
  app: ReturnType<typeof setup>,
  account: string,
  authorization?: string,
  body: unknown = { authorIds: ["10"] },
) {
  const headers = new Headers({
    "Content-Type": "application/json",
  });

  if (authorization) {
    headers.set("Authorization", authorization);
  }

  return app.request(
    `/v2/accounts/${account}/activity/users/batch`,
    {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    },
    { DB: db },
  );
}

describe("account authorization HTTP boundary", () => {
  it("rejects anonymous requests", async () => {
    const response = await activity(setup(), "100");

    expect(response.status).toBe(401);
    expect(readUserActivity).not.toHaveBeenCalled();
  });

  it("rejects legacy administrative credentials", async () => {
    const response = await activity(setup(), "100", "Bearer legacy-admin");

    expect(response.status).toBe(401);
    expect(readUserActivity).not.toHaveBeenCalled();
  });

  it("rejects access to another account", async () => {
    const response = await activity(setup(), "200", "Bearer " + token);

    expect(response.status).toBe(403);
    expect(readUserActivity).not.toHaveBeenCalled();
  });

  it("queries only the authorized account", async () => {
    const response = await activity(setup(), "100", "Bearer " + token);

    expect(response.status).toBe(200);
    expect(readUserActivity).toHaveBeenCalledWith(db, "100", ["10"]);

    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("rejects account overrides in the request body", async () => {
    const response = await activity(setup(), "100", "Bearer " + token, {
      authorIds: ["10"],
      accountId: "200",
    });

    expect(response.status).toBe(400);
    expect(readUserActivity).not.toHaveBeenCalled();
  });

  it("rejects invalid account identities", async () => {
    const response = await activity(setup(), "username", "Bearer " + token);

    expect(response.status).toBe(400);
    expect(readUserActivity).not.toHaveBeenCalled();
  });

  it("rejects oversized activity batches", async () => {
    const response = await activity(setup(), "100", "Bearer " + token, {
      authorIds: Array(51).fill("10"),
    });

    expect(response.status).toBe(400);
    expect(readUserActivity).not.toHaveBeenCalled();
  });

  it("rechecks authorization after grant revocation", async () => {
    const app = setup();

    const first = await activity(app, "100", "Bearer " + token);

    expect(first.status).toBe(200);

    vi.mocked(authorizeAccount).mockResolvedValue(false);

    const second = await activity(app, "100", "Bearer " + token);

    expect(second.status).toBe(403);
    expect(readUserActivity).toHaveBeenCalledTimes(1);
  });

  it("rechecks authentication after credential revocation", async () => {
    const app = setup();

    vi.mocked(authenticateCredential).mockResolvedValue(null);

    const response = await activity(app, "100", "Bearer " + token);

    expect(response.status).toBe(401);
    expect(readUserActivity).not.toHaveBeenCalled();
  });

  it("returns only explicitly granted accounts", async () => {
    const response = await setup().request(
      "/v2/session",
      {
        headers: {
          Authorization: "Bearer " + token,
        },
      },
      { DB: db },
    );

    expect(response.status).toBe(200);

    expect(await response.json()).toEqual({
      principalId: principal.id,
      accounts: ["100"],
    });
  });

  it("prevents write privilege escalation", async () => {
    setup();

    const app = new Hono<AccountSecurityEnv>();

    app.post(
      "/accounts/:account/write",
      requirePrincipal,
      requireAccount("write"),
      (c) => c.json({ accepted: true }),
    );

    const response = await app.request(
      "/accounts/100/write",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
        },
      },
      { DB: db },
    );

    expect(response.status).toBe(403);
  });

  it("fails closed when authorization storage fails", async () => {
    const app = setup();

    app.onError((_error, c) => c.json({ error: "UNAVAILABLE" }, 503));

    vi.mocked(authorizeAccount).mockRejectedValue(
      Error("database unavailable"),
    );

    const response = await activity(app, "100", "Bearer " + token);

    expect(response.status).toBe(503);
    expect(readUserActivity).not.toHaveBeenCalled();
  });
});
