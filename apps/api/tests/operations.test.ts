import { describe, expect, it } from "vitest";
import { fixture } from "./integration-fixture";

describe("operation leases", () => {
  it("normalizes duplicates and prevents double claims", async () => {
    const f = fixture();

    try {
      const path = await f.operation();
      const lease = await f.claim(path);

      expect(lease.attempts).toBe(1);

      expect(JSON.parse(lease.payload).userIds).toEqual(["300", "400"]);

      expect((await f.request(`${path}/claim`, "POST")).status).toBe(409);

      const members = await f.request(`${path}/members`);

      expect(await members.json()).toHaveLength(2);
    } finally {
      f.sqlite.close();
    }
  });

  it("rejects stale leases and preserves completed members", async () => {
    const f = fixture();

    try {
      const path = await f.operation();
      const first = await f.claim(path);

      const member = `${path}/members/300`;
      const result = { status: "complete" };

      expect(
        (await f.request(member, "POST", result, first.lease_token)).status,
      ).toBe(200);

      const replay = await f.request(member, "POST", result, first.lease_token);

      expect(replay.status).toBe(200);
      expect(await replay.json()).toMatchObject({
        replayed: true,
      });

      f.sqlite.exec("UPDATE list_operations SET lease_until=0");

      const second = await f.claim(path);

      expect(second.attempts).toBe(2);
      expect(second.lease_token).not.toBe(first.lease_token);

      expect(
        (
          await f.request(
            `${path}/heartbeat`,
            "POST",
            undefined,
            first.lease_token,
          )
        ).status,
      ).toBe(409);

      expect(
        (
          await f.request(
            `${path}/heartbeat`,
            "POST",
            undefined,
            second.lease_token,
          )
        ).status,
      ).toBe(200);

      const members = await f.request(`${path}/members`);

      expect(await members.json()).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            user_id: "300",
            status: "complete",
          }),
        ]),
      );
    } finally {
      f.sqlite.close();
    }
  });
});

describe("operation completion and recovery", () => {
  it("requires all members before completion", async () => {
    const f = fixture();

    try {
      const path = await f.operation();
      const { lease_token: token } = await f.claim(path);

      const result = { status: "complete" };

      expect(
        (await f.request(`${path}/result`, "POST", result, token)).status,
      ).toBe(409);

      for (const id of ["300", "400"]) {
        expect(
          (await f.request(`${path}/members/${id}`, "POST", result, token))
            .status,
        ).toBe(200);
      }

      expect(
        (await f.request(`${path}/result`, "POST", result, token)).status,
      ).toBe(200);

      expect(
        f.sqlite
          .prepare("SELECT status,lease_token FROM list_operations")
          .get(),
      ).toMatchObject({
        status: "complete",
        lease_token: null,
      });
    } finally {
      f.sqlite.close();
    }
  });

  it("recovers abandoned operations and limits retries", async () => {
    const f = fixture();

    try {
      const path = await f.operation();

      for (let attempt = 1; attempt <= 5; attempt++) {
        const lease = await f.claim(path);

        expect(lease.attempts).toBe(attempt);

        f.sqlite.exec("UPDATE list_operations SET lease_until=0");
      }

      expect((await f.request(`${path}/claim`, "POST")).status).toBe(409);

      expect((await f.request("/operations")).status).toBe(200);

      expect(
        f.sqlite.prepare("SELECT status,attempts FROM list_operations").get(),
      ).toMatchObject({
        status: "failed",
        attempts: 5,
      });
    } finally {
      f.sqlite.close();
    }
  });
});
