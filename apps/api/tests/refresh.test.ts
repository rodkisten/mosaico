import { describe, expect, it } from "vitest";
import { fixture } from "./integration-fixture";

describe("refresh reconciliation", () => {
  it("stages pages, rejects conflicts and reconciles once", async () => {
    const f = fixture();

    try {
      const started = await f.request("/lists/100/refresh", "POST");

      expect(started.status).toBe(202);

      const { id } = (await started.json()) as {
        id: string;
      };

      const path = `/refresh/${id}`;

      const first = {
        cursor: null,
        nextCursor: "next-page",
        members: [{ id: "400", username: "newmember" }],
      };

      expect((await f.request(`${path}/pages`, "POST", first)).status).toBe(
        200,
      );

      const replay = await f.request(`${path}/pages`, "POST", first);

      expect(replay.status).toBe(200);
      expect(await replay.json()).toMatchObject({
        replayed: true,
      });

      expect(
        (await f.request(`${path}/pages`, "POST", { ...first, members: [] }))
          .status,
      ).toBe(409);

      expect((await f.request(`${path}/complete`, "POST")).status).toBe(409);

      expect(
        f.sqlite
          .prepare("SELECT user_id FROM members WHERE list_id='100'")
          .all(),
      ).toEqual([{ user_id: "300" }]);

      expect(
        (
          await f.request(`${path}/pages`, "POST", {
            cursor: "next-page",
            nextCursor: null,
            members: [{ id: "500", username: "anothermember" }],
          })
        ).status,
      ).toBe(200);

      for (let i = 0; i < 2; i++) {
        expect((await f.request(`${path}/complete`, "POST")).status).toBe(200);
      }

      expect(
        f.sqlite
          .prepare(
            "SELECT user_id FROM members WHERE list_id='100' ORDER BY user_id",
          )
          .all(),
      ).toEqual([{ user_id: "400" }, { user_id: "500" }]);

      expect(
        f.sqlite.prepare("SELECT COUNT(*) AS count FROM member_history").get(),
      ).toMatchObject({ count: 3 });

      expect(
        f.sqlite.prepare("SELECT COUNT(*) AS count FROM refresh_members").get(),
      ).toMatchObject({ count: 0 });
    } finally {
      f.sqlite.close();
    }
  });
});
