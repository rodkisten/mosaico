import { describe, expect, it } from "vitest";
import { fixture } from "./integration-fixture";

describe("operation provider ownership", () => {
  it("rejects lists owned by different accounts", async () => {
    const f = fixture();
    try {
      f.sqlite.exec("UPDATE lists SET owner_id='901' WHERE id='100'");
      const response = await f.request("/operations", "POST", {
        sourceListId: "100",
        targetListId: "200",
        userIds: ["300"],
      });
      expect(response.status).toBe(409);
    } finally {
      f.sqlite.close();
    }
  });

  it("rejects a claim with the wrong account", async () => {
    const f = fixture();
    try {
      const path = await f.operation();
      const response = await f.request(path + "/claim", "POST", {
        provider: "prisma",
        accountId: "901",
      });
      expect(response.status).toBe(409);
      expect((await f.claim(path)).attempts).toBe(1);
    } finally {
      f.sqlite.close();
    }
  });

  it("rejects a claim if ownership has changed since creation", async () => {
    const f = fixture();
    try {
      const path = await f.operation();
      f.sqlite.exec("UPDATE lists SET owner_id='901' WHERE id='200'");
      expect((await f.request(path + "/claim", "POST")).status).toBe(409);
    } finally {
      f.sqlite.close();
    }
  });

  it("switches providers only after a lease expires", async () => {
    const f = fixture();
    try {
      const path = await f.operation();
      const first = await f.request(path + "/claim", "POST", {
        provider: "prisma",
        accountId: "900",
      });
      expect(first.status).toBe(200);
      const lease = (await first.json()) as { lease_token: string };
      expect(
        (
          await f.request(
            path + "/members/300",
            "POST",
            { status: "complete" },
            lease.lease_token,
          )
        ).status,
      ).toBe(200);
      expect((await f.request(path + "/claim", "POST")).status).toBe(409);
      f.sqlite.exec("UPDATE list_operations SET lease_until=0");
      const second = await f.claim(path);
      expect(second.lease_token).not.toBe(lease.lease_token);
      expect(
        f.sqlite
          .prepare("SELECT provider,account_id FROM list_operations")
          .get(),
      ).toMatchObject({ provider: "x3", account_id: "900" });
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

describe("durable operation cooldown", () => {
  it("releases lease without consuming an attempt", async () => {
    const f = fixture();
    try {
      const path = await f.operation();
      const another = await f.operation();
      const lease = await f.claim(path);
      const until = Date.now() + 60000;
      const body = {
        status: "failed",
        retry: true,
        cooldown: { action: "add", until },
      };
      const result = await f.request(
        path + "/result",
        "POST",
        body,
        lease.lease_token,
      );
      expect(result.status).toBe(200);
      expect(
        f.sqlite
          .prepare(
            "SELECT status,attempts,retry_at FROM list_operations WHERE id=?",
          )
          .get(path.split("/").at(-1)!),
      ).toMatchObject({ status: "pending", attempts: 0, retry_at: until });
      expect((await f.request(path + "/claim", "POST")).status).toBe(409);
      expect((await f.request(another + "/claim", "POST")).status).toBe(409);
      expect(
        (await f.request(path + "/result", "POST", body, lease.lease_token))
          .status,
      ).toBe(409);
      f.sqlite.exec("UPDATE operation_cooldowns SET until_at=0");
      f.sqlite.exec("UPDATE list_operations SET retry_at=0");
      expect((await f.claim(path)).attempts).toBe(1);
    } finally {
      f.sqlite.close();
    }
  });
});
