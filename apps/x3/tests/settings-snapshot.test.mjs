import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(
  new URL("../src/settings-snapshot.ts", import.meta.url),
  "utf8",
);

const compiled = ts.transpileModule(source, {
  compilerOptions: {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
  },
}).outputText;

const { normalizeSettings, normalizeSettingsPatch, mergeSettings } =
  await import(
    "data:text/javascript;base64," + Buffer.from(compiled).toString("base64")
  );

const defaults = {
  lists: true,
  search: true,
  native: false,
};

test("old snapshots preserve settings when new flags appear", () => {
  assert.deepEqual(normalizeSettings(defaults, { lists: false }), {
    lists: false,
    search: true,
    native: false,
  });
});

test("invalid values cannot replace boolean defaults", () => {
  assert.deepEqual(
    normalizeSettings(defaults, {
      lists: "false",
      search: null,
      native: 1,
    }),
    defaults,
  );
});

test("unknown settings are ignored", () => {
  assert.deepEqual(
    normalizeSettingsPatch(defaults, {
      lists: false,
      unknown: true,
    }),
    { lists: false },
  );
});

test("explicit false is preserved in pending changes", () => {
  assert.deepEqual(
    normalizeSettingsPatch(defaults, {
      lists: false,
      native: true,
    }),
    {
      lists: false,
      native: true,
    },
  );
});

test("pending changes take precedence over primary snapshot", () => {
  assert.deepEqual(
    mergeSettings(
      defaults,
      { lists: false, search: false },
      { lists: true, search: false },
      { lists: false, native: true },
    ),
    {
      lists: false,
      search: false,
      native: true,
    },
  );
});

test("missing snapshots preserve defaults", () => {
  assert.deepEqual(mergeSettings(defaults, null, undefined, {}), defaults);
});

test("merging does not mutate input snapshots", () => {
  const previous = Object.freeze({ lists: false });

  mergeSettings(defaults, previous, { lists: true });

  assert.deepEqual(previous, { lists: false });
});

test("corrupt pending snapshot is ignored", () => {
  assert.deepEqual(normalizeSettingsPatch(defaults, "corrupt"), {});
});
