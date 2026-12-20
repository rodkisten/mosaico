import test from "node:test";
import assert from "node:assert/strict";
import { normalizeSnapshotImages } from "../src/snapshot-images.ts";

const base = { listId: "123", name: "Test", ownerId: "456" };
test("optional invalid avatar and banner never discard member identities", () => {
  const snapshot = {
    ...base,
    imageUrl: "",
    members: [
      { id: "1", username: "one", avatarUrl: "" },
      { id: "2", username: "two", avatarUrl: "not a URL" },
      {
        id: "3",
        username: "three",
        avatarUrl: "https://pbs.twimg.com/profile_images/a.jpg",
      },
      { id: "4", username: "four", avatarUrl: "data:image/png;base64,abc" },
      {
        id: "5",
        username: "five",
        avatarUrl: "https://user:pass@example.com/a",
      },
    ],
  };
  const normalized = normalizeSnapshotImages(snapshot);
  assert.equal(normalized.imageUrl, undefined);
  assert.deepEqual(
    normalized.members.map((member) => member.id),
    ["1", "2", "3", "4", "5"],
  );
  assert.deepEqual(
    normalized.members.map((member) => member.avatarUrl),
    [undefined, undefined, snapshot.members[2].avatarUrl, undefined, undefined],
  );
  assert.equal(snapshot.members[0].avatarUrl, "");
  assert.deepEqual(normalizeSnapshotImages(normalized), normalized);
});
