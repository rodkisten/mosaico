import { describe, expect, it } from "vitest";
import { fixture } from "./integration-fixture";

describe("Prisma dispatch authorization", () => {
  it("binds fence to owner, member, list and lease", async () => {
    const f = fixture();
    try {
      const path = await f.operation();
      const claim = await f.request(path + "/claim", "POST", {
        provider: "prisma",
        accountId: "900",
      });
      expect(claim.status).toBe(200);
      const { lease_token: lease } = (await claim.json()) as {
        lease_token: string;
      };
      const body = {
        action: "add",
        accountId: "900",
        listId: "200",
        userId: "300",
      };
      const authorize = (patch: object, token = lease) =>
        f.request(
          path + "/authorize-member",
          "POST",
          { ...body, ...patch },
          token,
        );
      expect((await authorize({})).status).toBe(200);
      expect((await authorize({ accountId: "901" })).status).toBe(409);
      expect((await authorize({ listId: "100" })).status).toBe(409);
      expect((await authorize({ userId: "500" })).status).toBe(409);
      expect((await authorize({}, "wrong")).status).toBe(409);
      await f.request(
        path + "/members/300",
        "POST",
        { status: "complete" },
        lease,
      );
      expect((await authorize({})).status).toBe(409);
      f.sqlite.exec("UPDATE list_operations SET lease_until=0");
      expect((await authorize({ userId: "400" })).status).toBe(409);
    } finally {
      f.sqlite.close();
    }
  });

  it("does not authorize an X3 lease for Prisma dispatch", async () => {
    const f = fixture();
    try {
      const path = await f.operation();
      const lease = await f.claim(path);
      expect(
        (
          await f.request(
            path + "/authorize-member",
            "POST",
            { action: "add", accountId: "900", listId: "200", userId: "300" },
            lease.lease_token,
          )
        ).status,
      ).toBe(409);
    } finally {
      f.sqlite.close();
    }
  });

  it("resumes failed work without deleting completed checkpoints", async () => {
    const f = fixture();
    try {
      const path = await f.operation();
      const lease = await f.claim(path);
      const member = path + "/members/300";
      await f.request(
        member,
        "POST",
        { status: "complete" },
        lease.lease_token,
      );
      expect((await f.request(path + "/resume", "POST")).status).toBe(409);
      await f.request(
        path + "/result",
        "POST",
        { status: "failed" },
        lease.lease_token,
      );
      expect((await f.request(path + "/resume", "POST")).status).toBe(200);
      expect((await f.claim(path)).attempts).toBe(1);
      const members = await f.request(path + "/members");
      expect(await members.json()).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ user_id: "300", status: "complete" }),
        ]),
      );
    } finally {
      f.sqlite.close();
    }
  });
});
