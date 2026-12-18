import test from "node:test";
import assert from "node:assert/strict";
import { mergeMembers } from "../src/member-merge.ts";

const member = {
  listId: "100",
  handle: "Example",
  name: "Example",
};

const enriched = {
  ...member,
  name: "Example User",
  avatar: "https://pbs.twimg.com/profile_images/1/avatar.jpg",
  userId: "123",
};

test("enriches an existing cached member", () => {
  assert.deepEqual(mergeMembers([member], [enriched]), [enriched]);
});

test("preserves enrichment during subsequent DOM scans", () => {
  assert.deepEqual(mergeMembers([enriched], [member]), [enriched]);
});

test("deduplicates case-insensitive handles", () => {
  const result = mergeMembers([member], [{ ...enriched, handle: "example" }]);
  assert.equal(result.length, 1);
  assert.equal(result[0].userId, "123");
});

test("keeps memberships in independent lists", () => {
  assert.equal(
    mergeMembers([member], [{ ...member, listId: "200" }]).length,
    2,
  );
});

test("preserves numeric identity when DOM lacks it", () => {
  const result = mergeMembers(
    [enriched],
    [{ ...member, name: "Updated Name" }],
  );
  assert.equal(result[0].userId, "123");
  assert.equal(result[0].name, "Updated Name");
});

test("does not mix conflicting numeric identities", () => {
  const result = mergeMembers([enriched], [{ ...member, userId: "456" }]);
  assert.equal(result[0].userId, "456");
  assert.equal(result[0].avatar, undefined);
});

test("does not discard members absent from the viewport", () => {
  assert.equal(mergeMembers([enriched], []).length, 1);
});

test("repeated scans are idempotent", () => {
  const first = mergeMembers([member], [enriched]);
  assert.deepEqual(mergeMembers(first, [enriched]), first);
});

test("does not mutate input records", () => {
  const old = Object.freeze({ ...member });
  mergeMembers([old], [enriched]);
  assert.equal(old.name, "Example");
});
