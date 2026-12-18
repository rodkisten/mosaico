import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const bundle = await readFile(
  new URL("../x3.preview.user.js", import.meta.url),
  "utf8",
);

const browser = await chromium.launch({
  headless: true,
});

try {
  const context = await browser.newContext();

  await context.route("**/*", async (route) => {
    const request = route.request();

    if (
      request.isNavigationRequest() &&
      new URL(request.url()).origin === "https://x.com"
    ) {
      await route.fulfill({
        contentType: "text/html",
        body: "<html><body><main>Test</main></body></html>",
      });
    } else {
      await route.abort();
    }
  });

  await context.addInitScript({
    content: bundle,
  });

  const page = await context.newPage();

  await page.goto("https://x.com/home?x3-channel=feat/x3-missing");

  const recovery = page.locator("#x3-channel-recovery");

  await recovery.waitFor({
    state: "visible",
    timeout: 10000,
  });

  assert.equal(await page.locator("#x3-root").count(), 0);

  await recovery.click();

  await page.waitForSelector('#x3-root[data-x3-ready="true"]', {
    state: "attached",
    timeout: 15000,
  });

  assert.equal(
    await page.locator("#x3-root").getAttribute("data-x3-channel"),
    "main",
  );

  assert.equal(await page.locator("#x3-root").count(), 1);

  console.log("PASS missing channel recovery");
  console.log("PASS return to Stable");
} finally {
  await browser.close();
}
