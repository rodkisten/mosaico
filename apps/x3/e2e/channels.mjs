import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const stable = await readFile(
  new URL("../x3.preview.user.js", import.meta.url),
  "utf8",
);

const experimental = await readFile(
  new URL("../x3.channel.preview.user.js", import.meta.url),
  "utf8",
);

const branch = process.env.X3_TEST_BRANCH ?? "feat/x3-dual-channel";

const browser = await chromium.launch({
  headless: true,
});

try {
  for (const order of [
    [stable, experimental],
    [experimental, stable],
  ]) {
    const context = await browser.newContext({
      serviceWorkers: "block",
      viewport: {
        width: 390,
        height: 844,
      },
    });

    try {
      await context.route("**/*", async (route) => {
        if (
          route.request().isNavigationRequest() &&
          new URL(route.request().url()).origin === "https://x.com"
        ) {
          await route.fulfill({
            contentType: "text/html",
            body:
              "<!doctype html><html><head></head>" +
              "<body><main>X3 test</main></body></html>",
          });
        } else {
          await route.abort();
        }
      });

      await context.addInitScript({
        content: order.join("\n;\n"),
      });

      const pages = await Promise.all([context.newPage(), context.newPage()]);

      const expected = ["main", branch];

      for (const [index, page] of pages.entries()) {
        const selected = expected[index];

        await page.goto(
          "https://x.com/home" +
            (selected === "main"
              ? ""
              : "?x3-channel=" + encodeURIComponent(selected)),
        );

        await page.waitForSelector('#x3-root[data-x3-ready="true"]', {
          state: "attached",
          timeout: 15000,
        });

        assert.equal(await page.locator("#x3-root").count(), 1);

        assert.equal(
          await page.locator("#x3-root").getAttribute("data-x3-channel"),
          selected,
        );

        assert.equal(
          await page.locator("html").getAttribute("data-x3-runtime-owner"),
          selected,
        );

        await page.goto("https://x.com/home");

        await page.waitForSelector('#x3-root[data-x3-ready="true"]', {
          state: "attached",
          timeout: 15000,
        });

        assert.equal(
          await page.locator("#x3-root").getAttribute("data-x3-channel"),
          selected,
        );

        console.log(`PASS exclusive runtime: ${selected}`);
      }

      const databases = await pages[0].evaluate(async () =>
        (await indexedDB.databases()).map((database) => database.name),
      );

      assert.ok(databases.includes("x3-settings"));

      assert.ok(databases.some((name) => name?.startsWith("x3-settings--")));

      console.log("PASS independent settings databases");

      console.log("PASS concurrent tabs and persistent selection");
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
