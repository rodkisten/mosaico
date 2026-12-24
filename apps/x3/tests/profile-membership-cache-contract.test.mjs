import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(
  new URL("../src/ProfileLists.tsx", import.meta.url),
  "utf8",
);

test("profile memberships reuse existing IndexedDB", () => {
  assert.match(source, /read<List\[\] \| null>/);
  assert.match(source, /save\(cacheKey, lists, account\)/);
  assert.doesNotMatch(source, /indexedDB\.open/);
});

test("membership cache is scoped by account and handle", () => {
  assert.match(
    source,
    /"profile-memberships-cache",\s*account,\s*normalizedHandle/,
  );
  assert.match(source, /handle\?\.toLowerCase\(\)/);
});

test("remote query waits for cache hydration", () => {
  assert.match(source, /enabled: active && cached\.isFetched/);
});

test("missing cache is distinct from confirmed empty cache", () => {
  assert.match(source, /Array\.isArray\(rows\) \? rows : null/);
  assert.match(source, /Array\.isArray\(cached\.data\)/);
});

test("remote data takes precedence over cached memberships", () => {
  assert.match(source, /remote\.data \?\? cached\.data \?\? \[\]/);
});

test("successful revalidation updates persistent and query caches", () => {
  assert.match(source, /await save\(cacheKey, lists, account\)/);
  assert.match(source, /client\.setQueryData\(cacheQueryKey, lists\)/);
});

test("remote errors retain a visible fallback", () => {
  assert.match(source, /Dados locais · Tentar atualizar/);
  assert.match(source, /Último pertencimento conhecido/);
});

test("remote responses are guarded by session and abort checks", () => {
  const remote = source.slice(
    source.indexOf("const remote = useQuery"),
    source.indexOf("const data = remote.data"),
  );

  assert.ok((remote.match(/signal\.throwIfAborted\(\)/g) ?? []).length >= 2);

  assert.ok((remote.match(/account !== accountId\(\)/g) ?? []).length >= 2);
});
