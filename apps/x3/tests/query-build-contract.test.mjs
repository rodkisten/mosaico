import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { test } from "node:test";

function read(file) {
  return readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
}

test("build never rewrites component classes", () => {
  const source = read("build.mjs");

  assert.doesNotMatch(source, /transformTailwindPrefixes|tailwindPrefixPlugin/);

  assert.equal(
    existsSync(new URL("../prefix-tailwind-ast.mjs", import.meta.url)),
    false,
  );
});

test("build explicitly uses automatic React JSX", () => {
  const build = read("build.mjs");
  const source = read("tooling/react-build.mjs");

  assert.match(build, /\.\.\.reactBuildOptions/);

  assert.match(source, /jsx:\s*"automatic"/);
  assert.match(source, /jsxImportSource:\s*"react"/);
});

test("shared styles are scoped to X3", () => {
  const source = read("src/shared-query.css");

  assert.match(source, /@scope\s*\(#x3-root\)/);
  assert.match(source, /data-theme="dark"/);
  assert.match(source, /--color-secondary:/);
  assert.match(source, /--color-popover:/);
});

test("dropdown portal defaults to X3 root", () => {
  const source = read("components/ui/dropdown-menu.tsx");

  assert.match(source, /container\s*\?\?\s*getX3PortalContainer\(\)/);
});

test("Query Dock uses consumer positioning props", () => {
  const source = read("src/DockComposer.tsx");

  assert.match(source, /positionerClassName="z-\[10001\]!"/);

  assert.match(source, /positionerClassName="z-\[10002\]!"/);
});

test("CVA defaults preserve semantic variant names", () => {
  const adapter = read("components/ui/button.tsx");

  assert.match(
    adapter,
    /export\s+\*\s+from\s+"@rodkisten\/uai-ui\/components\/button"/,
  );

  const source = readFileSync(
    new URL(import.meta.resolve("@rodkisten/uai-ui/components/button")),
    "utf8",
  );

  assert.match(source, /variant:\s*"default"/);
  assert.match(source, /size:\s*"default"/);

  assert.doesNotMatch(source, /(?:variant|size):\s*"xthree:/);
});
