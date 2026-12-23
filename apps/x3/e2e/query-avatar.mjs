import assert from "node:assert/strict";
import { build } from "esbuild";
import { chromium } from "playwright";
import {
  reactBuildOptions,
  assertReactSingleton,
} from "../tooling/react-build.mjs";

const result = await build({
  entryPoints: ["e2e/query-avatar.fixture.tsx"],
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

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=",
  "base64",
);

try {
  const context = await browser.newContext();

  try {
    const requests = [];
    const errors = [];

    await context.route("**/*", async (route) => {
      const url = route.request().url();

      requests.push(url);

      if (url.endsWith("/broken.png")) {
        await route.fulfill({
          status: 404,
          body: "",
        });

        return;
      }

      if (url.endsWith("/valid.png") || url.endsWith("/replacement.png")) {
        await route.fulfill({
          status: 200,
          contentType: "image/png",
          body: png,
        });

        return;
      }

      await route.abort();
    });

    const page = await context.newPage();

    page.on("pageerror", (error) => {
      errors.push(error.message);
    });

    await page.setContent(`
      <div id="x3-root">
        <div id="fixture"></div>
      </div>
    `);

    await page.addScriptTag({
      content: result.outputFiles[0].text,
    });

    async function expectImage(filename) {
      await page.waitForFunction(
        (name) => {
          const image = document.querySelector('[data-list-avatar="image"]');

          return (
            image instanceof HTMLImageElement &&
            image.complete &&
            image.naturalWidth > 0 &&
            image.src.endsWith(name)
          );
        },
        filename,
        { timeout: 5000 },
      );
    }

    async function expectFallback() {
      await page.locator('[data-list-avatar="fallback"]').waitFor({
        state: "visible",
        timeout: 5000,
      });
    }

    async function click(name) {
      await page
        .getByRole("button", {
          name,
          exact: true,
        })
        .click();
    }

    await expectImage("valid.png");

    console.log("PASS: valid image");

    await click("Broken");
    await expectFallback();

    console.log("PASS: broken image fallback");

    await click("Replacement");
    await expectImage("replacement.png");

    console.log("PASS: changed URL recovers");

    await click("Missing");
    await expectFallback();

    console.log("PASS: missing image fallback");

    await click("Invalid");
    await expectFallback();

    assert.equal(
      requests.some((url) => url.startsWith("https://example.com/")),
      false,
    );

    console.log("PASS: invalid URL blocked");

    await click("Valid");
    await expectImage("valid.png");

    console.log("PASS: valid image restored");

    assert.equal(
      requests.filter((url) => url.endsWith("/broken.png")).length,
      1,
    );

    console.log("PASS: no broken image retry loop");

    assert.deepEqual(errors, []);

    console.log("PASS: zero runtime errors");
  } finally {
    await context.close();
  }
} finally {
  await browser.close();
}
