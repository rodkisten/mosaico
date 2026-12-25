import { readPrivateSnapshot } from "../src/security/private-list-repository";
import { describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import { accountRoutes } from "../src/security/account-routes";
import type { AccountSecurityEnv } from "../src/security/account-middleware";
import {
  authenticateCredential,
  authorizeAccount,
} from "../src/security/account-repository";
import {
  readAccountLists,
  readAccountListMembers,
} from "../src/security/account-list-repository";
import { hasAccountList } from "../src/security/resource-repository";

vi.mock("../src/security/account-repository", () => ({
  authenticateCredential: vi.fn(),
  authorizeAccount: vi.fn(),
  authorizedAccounts: vi.fn(),
}));

vi.mock("../src/security/account-list-repository", () => ({
  readAccountLists: vi.fn(),
  readAccountListMembers: vi.fn(),
}));

vi.mock("../src/security/resource-repository", () => ({
  hasAccountList: vi.fn(),
}));

vi.mock("../src/security/private-list-repository", () => ({
  readPrivateSnapshot: vi.fn(),
  updateAccountListPreferences: vi.fn(),
}));

const db = {} as D1Database;

function setup() {
  vi.resetAllMocks();
  vi.mocked(readPrivateSnapshot).mockResolvedValue({
    observed_at: 1,
    revision: 1,
  });

  vi.mocked(authenticateCredential).mockResolvedValue({ id: "operator-a" });

  vi.mocked(authorizeAccount).mockImplementation(
    async (_db, _actor, account) => account === "100",
  );

  vi.mocked(hasAccountList).mockImplementation(
    async (_db, account, listId) => account === "100" && listId === "10",
  );

  vi.mocked(readAccountLists).mockResolvedValue({
    items: [{ id: "10" }],
    nextCursor: null,
  });

  vi.mocked(readAccountListMembers).mockResolvedValue({
    items: [],
    nextCursor: null,
  });

  const app = new Hono<AccountSecurityEnv>().route("/v2", accountRoutes);

  return (path: string) =>
    app.request(
      "/v2" + path,
      {
        headers: {
          Authorization: "Bearer fixture",
        },
      },
      { DB: db },
    );
}

describe("account resource HTTP isolation", () => {
  it("never exposes legacy members without a private snapshot", async () => {
    const request = setup();

    vi.mocked(readPrivateSnapshot).mockResolvedValue(null);

    const response = await request("/accounts/100/lists/10/members");

    expect(response.status).toBe(409);
    expect(readAccountListMembers).not.toHaveBeenCalled();
  });

  it("requires authentication for list discovery", async () => {
    const request = setup();

    vi.mocked(authenticateCredential).mockResolvedValue(null);

    const response = await request("/accounts/100/lists");

    expect(response.status).toBe(401);
    expect(readAccountLists).not.toHaveBeenCalled();
  });

  it("denies another account catalog", async () => {
    const response = await setup()("/accounts/200/lists");

    expect(response.status).toBe(403);
    expect(readAccountLists).not.toHaveBeenCalled();
  });

  it("reads the authorized catalog only", async () => {
    const response = await setup()("/accounts/100/lists?after=5");

    expect(response.status).toBe(200);
    expect(readAccountLists).toHaveBeenCalledWith(db, "100", "5");
  });

  it("hides unassociated resources", async () => {
    const response = await setup()("/accounts/100/lists/20/members");

    expect(response.status).toBe(404);
    expect(readAccountListMembers).not.toHaveBeenCalled();
  });

  it("denies another account before resource lookup", async () => {
    const response = await setup()("/accounts/200/lists/10/members");

    expect(response.status).toBe(403);
    expect(hasAccountList).not.toHaveBeenCalled();
  });

  it("reads members of an explicitly associated list", async () => {
    const response = await setup()("/accounts/100/lists/10/members");

    expect(response.status).toBe(200);
    expect(readAccountListMembers).toHaveBeenCalledWith(db, "100", "10", "");
  });

  it("rejects malformed list identities", async () => {
    const response = await setup()("/accounts/100/lists/username/members");

    expect(response.status).toBe(400);
    expect(hasAccountList).not.toHaveBeenCalled();
  });

  it("rejects malformed pagination cursors", async () => {
    const response = await setup()("/accounts/100/lists?after=invalid");

    expect(response.status).toBe(400);
    expect(readAccountLists).not.toHaveBeenCalled();
  });

  it("rechecks association on subsequent requests", async () => {
    const request = setup();

    const path = "/accounts/100/lists/10/members";

    expect((await request(path)).status).toBe(200);

    vi.mocked(hasAccountList).mockResolvedValue(false);

    expect((await request(path)).status).toBe(404);

    expect(readAccountListMembers).toHaveBeenCalledTimes(1);
  });
});
