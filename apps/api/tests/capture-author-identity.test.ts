import { describe, expect, it } from "vitest";
import { fixture } from "./integration-fixture";

type Fixture = ReturnType<typeof fixture>;

async function capture(
  f: Fixture,
  kind: "likes" | "bookmarks",
  payload: Record<string, unknown>,
  account = "900",
) {
  const path = `/captures/${account}/sources/${kind}`;

  const config = await f.request(path, "PUT", {
    kind,
    enabled: true,
    intervalSeconds: 60,
    destinationId: "channel:7",
    filters: {
      retweets: false,
      replies: false,
      quotes: true,
      media: "video",
      minLikes: 0,
      minRetweets: 0,
    },
  });

  expect(config.status).toBe(200);

  const response = await f.request(path + "/claim", "POST");
  expect(response.status).toBe(200);

  const claim = (await response.json()) as {
    leaseToken: string;
  };

  return f.request(path + "/pages", "POST", {
    leaseToken: claim.leaseToken,
    cursor: null,
    ...payload,
  });
}

function author(f: Fixture, account = "900") {
  return f.sqlite
    .prepare(
      "SELECT author_id FROM captured_tweets " +
        "WHERE account_id = ? AND tweet_id = '123'",
    )
    .get(account);
}

describe("Capture author identity: enrichment", () => {
  it("enriches a legacy capture without duplicating delivery", async () => {
    const f = fixture();

    try {
      expect((await capture(f, "likes", { tweetIds: ["123"] })).status).toBe(
        200,
      );

      expect(author(f)).toMatchObject({ author_id: null });

      const response = await capture(f, "bookmarks", {
        tweets: [{ tweetId: "123", authorId: "456" }],
      });

      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        recorded: 1,
        newDeliveries: 0,
      });
      expect(author(f)).toMatchObject({ author_id: "456" });
    } finally {
      f.sqlite.close();
    }
  });

  it("preserves known identity during legacy capture", async () => {
    const f = fixture();

    try {
      expect(
        (
          await capture(f, "likes", {
            tweets: [{ tweetId: "123", authorId: "456" }],
          })
        ).status,
      ).toBe(200);

      expect(
        (
          await capture(f, "bookmarks", {
            tweetIds: ["123"],
          })
        ).status,
      ).toBe(200);

      expect(author(f)).toMatchObject({ author_id: "456" });
    } finally {
      f.sqlite.close();
    }
  });

  it("does not replace an existing author identity", async () => {
    const f = fixture();

    try {
      for (const [kind, authorId] of [
        ["likes", "456"],
        ["bookmarks", "789"],
      ] as const) {
        expect(
          (
            await capture(f, kind, {
              tweets: [{ tweetId: "123", authorId }],
            })
          ).status,
        ).toBe(200);
      }

      expect(author(f)).toMatchObject({ author_id: "456" });
    } finally {
      f.sqlite.close();
    }
  });

  it("preserves identity across duplicate input rows", async () => {
    const f = fixture();

    try {
      const response = await capture(f, "likes", {
        tweets: [{ tweetId: "123", authorId: "456" }, { tweetId: "123" }],
      });

      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        recorded: 1,
        newDeliveries: 1,
      });
      expect(author(f)).toMatchObject({ author_id: "456" });
    } finally {
      f.sqlite.close();
    }
  });
});

describe("Capture author identity: validation", () => {
  it("rejects invalid author identities", async () => {
    const f = fixture();

    try {
      expect(
        (
          await capture(f, "likes", {
            tweets: [{ tweetId: "123", authorId: "invalid" }],
          })
        ).status,
      ).toBe(400);

      expect(author(f)).toBeUndefined();
    } finally {
      f.sqlite.close();
    }
  });

  it("rejects ambiguous capture formats", async () => {
    const f = fixture();

    try {
      expect(
        (
          await capture(f, "likes", {
            tweetIds: ["123"],
            tweets: [{ tweetId: "123" }],
          })
        ).status,
      ).toBe(400);
    } finally {
      f.sqlite.close();
    }
  });
});

describe("Capture author identity: isolation", () => {
  it("isolates identity by account", async () => {
    const f = fixture();

    try {
      for (const account of ["900", "901"]) {
        expect(
          (
            await capture(
              f,
              "likes",
              {
                tweets: [
                  {
                    tweetId: "123",
                    authorId: account === "900" ? "456" : "789",
                  },
                ],
              },
              account,
            )
          ).status,
        ).toBe(200);
      }

      expect(author(f, "900")).toMatchObject({
        author_id: "456",
      });

      expect(author(f, "901")).toMatchObject({
        author_id: "789",
      });
    } finally {
      f.sqlite.close();
    }
  });
});
