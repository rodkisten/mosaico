import { describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import { accountRoutes } from "../src/security/account-routes";
import type { AccountSecurityEnv } from "../src/security/account-middleware";
import {
  authenticateCredential,
  authorizeAccount,
} from "../src/security/account-repository";
import { updateAccountListPreferences } from "../src/security/private-list-repository";

vi.mock("../src/security/account-repository", () => ({
  authenticateCredential: vi.fn(),
  authorizeAccount: vi.fn(),
  authorizedAccounts: vi.fn(),
}));

vi.mock("../src/security/private-list-repository", () => ({
  readPrivateSnapshot: vi.fn(),
  updateAccountListPreferences: vi.fn(),
}));

const db = {} as D1Database;

function setup() {
  vi.resetAllMocks();

  vi.mocked(authenticateCredential).mockResolvedValue({ id: "operator-a" });

  vi.mocked(authorizeAccount).mockImplementation(
    async (_db, _principal, account, permission) =>
      account === "100" && permission === "write",
  );

  vi.mocked(updateAccountListPreferences).mockResolvedValue(true);

  const app = new Hono<AccountSecurityEnv>().route("/v2", accountRoutes);

  return (account = "100", body: unknown = { pinned: true }) =>
    app.request(
      `/v2/accounts/${account}/lists/10/preferences`,
      {
        method: "PATCH",
        headers: {
          Authorization: "Bearer fixture",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      },
      { DB: db },
    );
}

describe("private list preference authorization", () => {
  it("requires an authenticated principal", async () => {
    const request = setup();

    vi.mocked(authenticateCredential).mockResolvedValue(null);

    expect((await request()).status).toBe(401);
    expect(updateAccountListPreferences).not.toHaveBeenCalled();
  });

  it("denies cross-account mutations", async () => {
    expect((await setup()("200")).status).toBe(403);
    expect(updateAccountListPreferences).not.toHaveBeenCalled();
  });

  it("requires write permission", async () => {
    const request = setup();

    vi.mocked(authorizeAccount).mockResolvedValue(false);

    expect((await request()).status).toBe(403);
    expect(updateAccountListPreferences).not.toHaveBeenCalled();
  });

  it("updates only the authorized account association", async () => {
    expect((await setup()()).status).toBe(200);

    expect(updateAccountListPreferences).toHaveBeenCalledWith(
      db,
      "100",
      "10",
      undefined,
      true,
    );
  });

  it("rejects account overrides", async () => {
    const response = await setup()("100", {
      pinned: true,
      accountId: "200",
    });

    expect(response.status).toBe(400);
    expect(updateAccountListPreferences).not.toHaveBeenCalled();
  });

  it("rejects empty mutations", async () => {
    expect((await setup()("100", {})).status).toBe(400);
    expect(updateAccountListPreferences).not.toHaveBeenCalled();
  });

  it("hides missing or revoked associations", async () => {
    const request = setup();

    vi.mocked(updateAccountListPreferences).mockResolvedValue(false);

    expect((await request()).status).toBe(404);
  });
});
