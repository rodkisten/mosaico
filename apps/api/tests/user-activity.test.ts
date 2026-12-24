import { describe, expect, it } from "vitest";
import { fixture } from "./integration-fixture";

type Fixture = ReturnType<typeof fixture>;

function seedTweet(
  f: Fixture,
  account: string,
  tweet: string,
  author: string | null,
): void {
  f.sqlite
    .prepare(`
    INSERT INTO captured_tweets (
      account_id, tweet_id,
      first_seen_at, last_seen_at, author_id
    ) VALUES (?, ?, 1, 1, ?)
  `)
    .run(account, tweet, author);
}

function seedDelivery(
  f: Fixture,
  account: string,
  tweet: string,
  destination: string,
  state: string,
): void {
  f.sqlite
    .prepare(`
    INSERT INTO capture_delivery_outbox (
      account_id, tweet_id, destination_id,
      state, attempts, next_attempt_at, updated_at
    ) VALUES (?, ?, ?, ?, 0, 1, 1)
  `)
    .run(account, tweet, destination, state);
}

function request(f: Fixture, authorIds: unknown, account = "900") {
  return f.request(`/activity/${account}/users/batch`, "POST", { authorIds });
}

describe("user activity aggregation", () => {
  it("deduplicates publications across destinations", async () => {
    const f = fixture();

    seedTweet(f, "900", "1001", "300");
    seedTweet(f, "900", "1002", "300");

    seedDelivery(f, "900", "1001", "a", "sent");
    seedDelivery(f, "900", "1001", "b", "sent");
    seedDelivery(f, "900", "1002", "a", "pending");
    seedDelivery(f, "900", "1002", "b", "sending");

    const response = await request(f, ["300", "300"]);

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");

    expect(await response.json()).toMatchObject({
      accountId: "900",
      scope: "smart-capture",
      users: {
        "300": {
          captured: 2,
          saved: null,
          sent: 1,
          pending: 1,
          failed: 0,
          uncertain: 0,
        },
      },
    });
  });

  it("keeps overlapping delivery states distinct", async () => {
    const f = fixture();

    seedTweet(f, "900", "1001", "300");

    seedDelivery(f, "900", "1001", "a", "sent");
    seedDelivery(f, "900", "1001", "b", "failed");
    seedDelivery(f, "900", "1001", "c", "uncertain");

    const response = await request(f, ["300"]);

    expect(await response.json()).toMatchObject({
      users: {
        "300": {
          captured: 1,
          sent: 1,
          pending: 0,
          failed: 1,
          uncertain: 1,
        },
      },
    });
  });

  it("isolates accounts and excludes unknown authors", async () => {
    const f = fixture();

    seedTweet(f, "900", "1001", "300");
    seedTweet(f, "901", "1001", "300");
    seedTweet(f, "900", "1002", null);

    seedDelivery(f, "901", "1001", "a", "sent");

    const response = await request(f, ["300", "400"]);

    expect(await response.json()).toMatchObject({
      users: {
        "300": { captured: 1, sent: 0, saved: null },
        "400": { captured: 0, sent: 0, saved: null },
      },
    });
  });

  it("counts captured publications without deliveries", async () => {
    const f = fixture();

    seedTweet(f, "900", "1001", "300");

    const response = await request(f, ["300"]);

    expect(await response.json()).toMatchObject({
      users: {
        "300": { captured: 1, sent: 0, pending: 0 },
      },
    });
  });
});

describe("user activity request validation", () => {
  it("accepts an empty batch", async () => {
    const response = await request(fixture(), []);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      users: {},
    });
  });

  it("rejects invalid author identities", async () => {
    const f = fixture();

    for (const ids of [["invalid"], [123], ["300", "1 OR 1=1"]]) {
      expect((await request(f, ids)).status).toBe(400);
    }
  });

  it("rejects invalid account identities", async () => {
    const response = await request(fixture(), ["300"], "invalid");

    expect(response.status).toBe(400);
  });

  it("rejects oversized batches", async () => {
    const ids = Array.from({ length: 51 }, (_, index) => String(index + 1));

    expect((await request(fixture(), ids)).status).toBe(400);
  });

  it("accepts the maximum batch size", async () => {
    const ids = Array.from({ length: 50 }, (_, index) => String(index + 1));

    const response = await request(fixture(), ids);

    expect(response.status).toBe(200);

    const result = (await response.json()) as {
      users: Record<string, unknown>;
    };

    expect(Object.keys(result.users)).toHaveLength(50);
  });
});
