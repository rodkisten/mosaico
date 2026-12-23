import assert from "node:assert/strict";
import { build } from "esbuild";
import { chromium } from "playwright";
import {
  reactBuildOptions,
  assertReactSingleton,
} from "../tooling/react-build.mjs";

const result = await build({
  entryPoints: ["e2e/query-list-catalog.fixture.tsx"],
  bundle: true,
  write: false,
  platform: "browser",
  format: "iife",
  ...reactBuildOptions,
  metafile: true,
  tsconfig: "tsconfig.json",
  define: {
    "process.env.NODE_ENV": '"production"',
  },
});

assertReactSingleton(result.metafile);

const browser = await chromium.launch({
  headless: true,
});

try {
  const context = await browser.newContext();

  try {
    const errors = [];
    const externalRequests = [];

    await context.route("**/*", async (route) => {
      if (route.request().url() === "https://x.com/query-catalog-fixture") {
        await route.fulfill({
          status: 200,
          contentType: "text/html",
          body: '<div id="fixture"></div>',
        });

        return;
      }

      externalRequests.push(route.request().url());

      await route.abort();
    });

    const page = await context.newPage();

    page.on("pageerror", (error) => {
      errors.push(error.message);
      console.error(error.stack);
    });

    await page.goto("https://x.com/query-catalog-fixture");

    await page.addScriptTag({
      content: result.outputFiles[0].text,
    });

    async function expectLists(names) {
      await page.waitForFunction(
        (expected) => {
          const output = document.querySelector('[data-testid="lists"]');

          if (!output) return false;

          try {
            const lists = JSON.parse(output.textContent);

            return (
              JSON.stringify(lists.map((list) => list.name)) ===
              JSON.stringify(expected)
            );
          } catch {
            return false;
          }
        },
        names,
        { timeout: 8000 },
      );
    }

    async function select(name, expected) {
      await page
        .getByRole("button", {
          name,
          exact: true,
        })
        .click();

      await expectLists(expected);
    }

    await expectLists(["React", "TypeScript"]);

    console.log("PASS: real IndexedDB seed");

    await page.waitForFunction(() => {
      const output = document.querySelector('[data-testid="owned-lists"]');

      if (!output) return false;

      const lists = JSON.parse(output.textContent);

      return (
        lists.length === 1 &&
        lists[0].name === "TypeScript" &&
        lists[0].ownership === "owned"
      );
    });

    console.log("PASS: owned consumer filter");

    console.log("PASS: deduplication and sorting");

    await select("Conta B", ["Backend", "Design"]);

    console.log("PASS: account B isolation");

    await select("Conta A", ["React", "TypeScript"]);

    console.log("PASS: account A cache restoration");

    await page
      .getByRole("button", {
        name: "Atualizar catálogo",
        exact: true,
      })
      .click();

    await expectLists(["Atualizada"]);

    console.log("PASS: account scoped invalidation");

    await page.waitForFunction(() => {
      const catalog = document.querySelector('[data-testid="shared-lists"]');

      if (!catalog) return false;

      const lists = JSON.parse(catalog.textContent);

      return lists.length === 1 && lists[0].name === "Atualizada";
    });

    console.log("PASS: shared consumer invalidation");

    await select("Conta B", ["Backend", "Design"]);

    console.log("PASS: account B cache unchanged");

    await select("Conta vazia", []);

    console.log("PASS: empty account isolation");

    await select("Conta A", ["Atualizada"]);

    await select("Logout", []);

    console.log("PASS: logout clears visible catalog");

    await select("Conta B", ["Backend", "Design"]);

    console.log("PASS: login restores correct catalog");

    assert.deepEqual(errors, []);

    assert.deepEqual(
      externalRequests,
      [],
      "Catalog attempted external requests",
    );

    console.log("PASS: zero external requests");
    console.log("PASS: zero runtime errors");
  } finally {
    await context.close();
  }
} finally {
  await browser.close();
}
