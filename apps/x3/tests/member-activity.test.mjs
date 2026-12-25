import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (name) =>
  readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8");

test("member activity uses one list-level query", () => {
  const source = read("ListPanel.tsx");

  assert.equal(source.match(/const activity = useUserActivity\(/g)?.length, 1);

  assert.match(source, /candidates\.map\(\(member\) => member\.userId\)/);
});

test("member identity is not inferred from handle", () => {
  const source = read("MemberActivity.tsx");

  assert.match(source, /validActivityId\(author\)/);
  assert.match(source, /Identidade do autor indisponível/);
  assert.doesNotMatch(source, /handle|username/);
});

test("query key isolates account and authors", () => {
  const source = read("use-user-activity.ts");

  assert.match(
    source,
    /queryKey: \["mosaico", "user-activity", account, ids\]/,
  );

  assert.match(source, /account === accountId\(\)/);
});

test("background polling is disabled", () => {
  assert.match(
    read("use-user-activity.ts"),
    /refetchIntervalInBackground: false/,
  );
});

test("member presentation uses shared compact indicators", () => {
  const source = read("MemberActivity.tsx");

  assert.match(source, /<ActivityIndicators/);
  assert.match(source, /density="compact"/);
  assert.match(source, /Atividade indisponível/);
});
