import test from "node:test";
import assert from "node:assert/strict";
import { parseLikesPage } from "../src/relay-likes-page.ts";

function response(entries) {
  return {
    data: {
      user: {
        result: {
          timeline_v2: {
            timeline: { instructions: [{ entries }] },
          },
        },
      },
    },
  };
}

function tweet(id) {
  return {
    content: { itemContent: { tweet_results: { result: { rest_id: id } } } },
  };
}

test("extracts unique tweets and bottom cursor", () => {
  const page = parseLikesPage(
    response([
      tweet("123"),
      tweet("123"),
      tweet("456"),
      { content: { cursorType: "Bottom", value: "next" } },
    ]),
  );
  assert.deepEqual(
    page.rows.map((row) => row.id),
    ["123", "456"],
  );
  assert.equal(page.cursor, "next");
});

test("accepts observed native Relay likesQuery response and snake-case cursor", () => {
  const raw = {
    data: {
      user_result_by_rest_id: {
        result: {
          favorites_by_time_timeline_v2: {
            timeline: {
              instructions: [
                {
                  entries: [
                    {
                      content: {
                        itemContent: {
                          tweet_results: {
                            rest_id: "123",
                            result: { __typename: "Tweet" },
                          },
                        },
                      },
                    },
                    {
                      content: {
                        itemContent: { tweet_results: { rest_id: "123" } },
                      },
                    },
                    { content: { cursor_type: "Top", value: "top" } },
                    { content: { cursor_type: "Bottom", value: "next" } },
                  ],
                },
              ],
            },
          },
        },
      },
    },
  };
  const page = parseLikesPage(raw);
  assert.deepEqual(page.rows, [
    { id: "123", url: "https://x.com/i/status/123" },
  ]);
  assert.equal(page.cursor, "next");
});

test("rejects unrecognized response rather than reporting completion", () => {
  assert.throws(() => parseLikesPage({ data: {} }));
});

test("recognizes an empty terminal page", () => {
  assert.deepEqual(parseLikesPage(response([])), {
    rows: [],
    cursor: undefined,
  });
});
