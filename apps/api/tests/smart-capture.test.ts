import { describe, expect, it } from "vitest";
import { fixture } from "./integration-fixture";

const filters = {
  retweets: false,
  replies: false,
  quotes: true,
  media: "video",
  minLikes: 0,
  minRetweets: 0,
};

const config = (
  kind: "likes" | "bookmarks" | "list",
  destinationId = "channel:7",
) => ({
  kind,
  enabled: true,
  intervalSeconds: 60,
  destinationId,
  filters,
});

describe("Prisma Smart Capture API: deduplication", () => {
  it("deduplicates liked and bookmarked tweets without resending", async () => {
    const f = fixture();
    try {
      for (const kind of ["likes", "bookmarks"] as const) {
        const path = `/captures/900/sources/${kind}`;
        expect((await f.request(path, "PUT", config(kind))).status).toBe(200);
        const claimResponse = await f.request(path + "/claim", "POST");
        expect(claimResponse.status).toBe(200);
        const claim = (await claimResponse.json()) as {
          leaseToken: string;
        };
        const page = await f.request(path + "/pages", "POST", {
          leaseToken: claim.leaseToken,
          cursor: null,
          tweetIds: ["123", "123"],
        });
        expect(page.status).toBe(200);
        expect(await page.json()).toMatchObject({
          recorded: 1,
          newDeliveries: kind === "likes" ? 1 : 0,
        });
      }

      expect(
        f.sqlite.prepare("SELECT COUNT(*) AS n FROM captured_tweets").get(),
      ).toMatchObject({ n: 1 });
      expect(
        f.sqlite
          .prepare("SELECT COUNT(*) AS n FROM captured_tweet_origins")
          .get(),
      ).toMatchObject({ n: 2 });
      expect(
        f.sqlite
          .prepare("SELECT COUNT(*) AS n FROM capture_delivery_outbox")
          .get(),
      ).toMatchObject({ n: 1 });

      const after = await f.request("/captures/900/deliveries");
      expect(after.status).toBe(200);
      const result = (await after.json()) as { items: unknown[] };
      expect(result.items).toHaveLength(1);
    } finally {
      f.sqlite.close();
    }
  });
});

describe("Prisma Smart Capture API: leases", () => {
  it("rejects stolen leases without inserting tweets", async () => {
    const f = fixture();
    try {
      const path = "/captures/900/sources/likes";
      expect((await f.request(path, "PUT", config("likes"))).status).toBe(200);
      const claim = (await (
        await f.request(path + "/claim", "POST")
      ).json()) as { leaseToken: string };
      f.sqlite.exec(
        "UPDATE capture_sources SET lease_token = 'stolen' " +
          "WHERE account_id = '900' AND source_id = 'likes'",
      );
      expect(
        (
          await f.request(path + "/pages", "POST", {
            leaseToken: claim.leaseToken,
            cursor: "next",
            tweetIds: ["123"],
          })
        ).status,
      ).toBe(409);
      expect(
        f.sqlite.prepare("SELECT COUNT(*) AS n FROM captured_tweets").get(),
      ).toMatchObject({ n: 0 });
    } finally {
      f.sqlite.close();
    }
  });
});

describe("Prisma Smart Capture API: validation", () => {
  it("requires a resolved destination and an owned list", async () => {
    const f = fixture();
    try {
      expect(
        (
          await f.request(
            "/captures/900/sources/likes",
            "PUT",
            config("likes", "default"),
          )
        ).status,
      ).toBe(400);
      expect(
        (
          await f.request(
            "/captures/901/sources/list:100",
            "PUT",
            config("list"),
          )
        ).status,
      ).toBe(403);
      expect((await f.request("/captures/due")).status).toBe(200);
    } finally {
      f.sqlite.close();
    }
  });
});

