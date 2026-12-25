import assert from "node:assert/strict";
import test from "node:test";

import {
  searchableQueryLists,
  filterQueryLists,
} from "../src/query-list-selection.ts";

const owned = {
  id: "1",
  name: "Owned",
  ownership: "owned",
};

const member = {
  id: "2",
  name: "Member",
  ownership: "member",
};

test("includes accessible lists regardless of ownership", () => {
  assert.deepEqual(searchableQueryLists([owned, member]), [owned, member]);
});

test("deduplicates list identities", () => {
  assert.deepEqual(searchableQueryLists([owned, owned, member]), [
    owned,
    member,
  ]);
});

test("rejects malformed identities", () => {
  assert.deepEqual(
    searchableQueryLists([
      owned,
      { id: "", name: "Invalid" },
      { id: "1 OR 2", name: "Invalid" },
    ]),
    [owned],
  );
});

test("retains the selected list while filtering", () => {
  assert.deepEqual(filterQueryLists([owned, member], "member", "1"), [
    owned,
    member,
  ]);
});

test("matches names without case sensitivity", () => {
  assert.deepEqual(filterQueryLists([owned, member], " MEMBER ", ""), [member]);
});

test("matches list identities", () => {
  assert.deepEqual(filterQueryLists([owned, member], "2", ""), [member]);
});

test("returns an empty result for unmatched terms", () => {
  assert.deepEqual(filterQueryLists([owned, member], "unknown", ""), []);
});

test("preserves original objects and order", () => {
  const result = searchableQueryLists([member, owned]);

  assert.equal(result[0], member);
  assert.equal(result[1], owned);
});
