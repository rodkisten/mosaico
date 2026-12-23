import { validateTouchMenus } from "./query-touch-contract.mjs";
import { validateQueryMenus } from "./query-menu-contract.mjs";
import {
  reactBuildOptions,
  assertReactSingleton,
} from "../tooling/react-build.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import { chromium } from "playwright";

const result = await build({
  entryPoints: ["e2e/query-composer.fixture.tsx"],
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

const bundle = result.outputFiles[0].text;
const css = [
  "@layer x3-base, theme, components, utilities;",
  await readFile("src/generated.css", "utf8"),
  await readFile("src/debug.css", "utf8"),
  await readFile("src/ui.css", "utf8"),
].join("\n");

const browser = await chromium.launch({
  headless: true,
});

try {
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    const context = await browser.newContext({
      viewport,
      hasTouch: viewport.width <= 430,
      reducedMotion: "reduce",
    });

    try {
      await context.route("**/*", (route) => route.abort());

      const page = await context.newPage();
      const errors = [];

      page.on("pageerror", (error) => {
        errors.push(error.message);
        console.error("[PAGE ERROR]", error.stack ?? error.message);
      });

      await page.setContent(`
        <!doctype html>
        <html>
          <body>
            <button id="native">Native</button>
            <div
              id="x3-root"
              data-theme="dark"
              style="--x3-bg:#000;--x3-fg:#e7e9ea"
            >
              <div id="fixture"></div>
            </div>
          </body>
        </html>
      `);

      const nativeBefore = await page
        .locator("#native")
        .evaluate((element) => ({
          display: getComputedStyle(element).display,
          padding: getComputedStyle(element).padding,
        }));

      await page.addStyleTag({ content: css });
      await page.addScriptTag({ content: bundle });

      page.on("console", (message) => {
        if (message.type() === "error") {
          console.error("[BROWSER CONSOLE]", message.text());
        }
      });

      try {
        await page.waitForFunction(
          () =>
            document.querySelector("#fixture input, #fixture textarea") !==
            null,
          { timeout: 5000 },
          { timeout: 5000 },
        );
      } catch (error) {
        console.error("[RENDER FAILURE]", error);
        console.error("[PAGE ERRORS]", errors);
        console.error(
          "[FIXTURE DOM]",
          await page.locator("#fixture").innerHTML(),
        );
        throw error;
      }

      console.log(
        "[COMPOSER DOM]",
        JSON.stringify(
          await page
            .locator("#fixture input, #fixture textarea, #fixture button")
            .evaluateAll((elements) =>
              elements.map((element) => ({
                tag: element.tagName,
                type: element.getAttribute("type"),
                label: element.getAttribute("aria-label"),
                title: element.getAttribute("title"),
                placeholder: element.getAttribute("placeholder"),
                text: element.textContent?.trim(),
                visible: element.getBoundingClientRect().width > 0,
              })),
            ),
        ),
      );

      const input = page.getByRole("textbox", {
        name: "Query",
      });

      const output = page.getByTestId("query-value");

      await input.waitFor({ timeout: 5000 });

      assert.equal(await output.textContent(), "#typescript");

      const removeButton = page.getByRole("button", {
        name: "Remover #typescript",
        exact: true,
      });

      await removeButton.waitFor({ timeout: 5000 });

      const metrics = await removeButton.evaluate((element) => {
        const pill = element.parentElement;

        if (!pill) {
          throw new Error("Pill container missing");
        }

        const buttonRect = element.getBoundingClientRect();
        const pillRect = pill.getBoundingClientRect();
        const buttonStyle = getComputedStyle(element);
        const pillStyle = getComputedStyle(pill);

        return {
          buttonWidth: buttonRect.width,
          buttonHeight: buttonRect.height,
          pillWidth: pillRect.width,
          pillHeight: pillRect.height,
          fontSize: pillStyle.fontSize,
          buttonMinHeight: buttonStyle.minHeight,
          buttonBackground: buttonStyle.backgroundColor,
          buttonBorder: buttonStyle.borderTopWidth,
        };
      });

      console.log("[REAL PILL METRICS]", JSON.stringify(metrics));

      assert.ok(metrics.buttonWidth > 0);
      assert.ok(metrics.buttonHeight > 0);
      assert.ok(metrics.buttonHeight < 44);
      assert.ok(metrics.pillHeight >= 24);
      assert.ok(metrics.pillHeight <= 32);
      assert.ok(metrics.pillWidth > 0);
      assert.equal(metrics.fontSize, "12px");
      assert.equal(metrics.buttonBorder, "0px");

      const trigger = page.locator('#fixture button[title="#typescript"]');

      await trigger.click();

      const menu = page
        .locator('#x3-root [role="menu"]')
        .filter({ visible: true })
        .first();

      await menu.waitFor({ timeout: 5000 });

      assert.ok(await menu.isVisible());

      await page.keyboard.press("Escape");

      await menu.waitFor({
        state: "hidden",
        timeout: 5000,
      });

      console.log("PASS: real portaled token menu");

      await input.fill("#react");
      await input.press("Enter");

      assert.equal(await output.textContent(), "#typescript #react");

      await page.getByRole("button", { name: "Desfazer" }).click();

      assert.equal(await output.textContent(), "#typescript");

      await page.getByRole("button", { name: "Refazer" }).click();

      assert.equal(await output.textContent(), "#typescript #react");

      await page
        .getByRole("button", {
          name: "Raw",
          exact: true,
        })
        .click();

      await page.locator("textarea").fill("#react filter:videos");

      assert.equal(await output.textContent(), "#react filter:videos");

      await page
        .getByRole("button", {
          name: "Visual",
          exact: true,
        })
        .click();

      await input.waitFor({ timeout: 5000 });

      const style = await input.evaluate((element) => ({
        fontSize: getComputedStyle(element).fontSize,
        width: element.getBoundingClientRect().width,
      }));

      assert.equal(style.fontSize, "16px");
      assert.ok(style.width > 0);

      const nativeAfter = await page.locator("#native").evaluate((element) => ({
        display: getComputedStyle(element).display,
        padding: getComputedStyle(element).padding,
      }));

      assert.deepEqual(nativeAfter, nativeBefore, "Native page styles changed");

      await page
        .getByRole("button", {
          name: "Limpar",
          exact: true,
        })
        .click();

      assert.equal(await output.textContent(), "");

      await input.fill("list:React");

      const listSuggestion = page.getByRole("button", {
        name: "React",
        exact: true,
      });

      await listSuggestion.waitFor({ timeout: 5000 });
      await listSuggestion.click();

      assert.equal(await output.textContent(), "list:1002");

      console.log("PASS: real list autocomplete");

      const removeList = page.getByRole("button", {
        name: "Remover list:1002",
        exact: true,
      });

      await removeList.click();

      assert.equal(await output.textContent(), "");

      console.log("PASS: remove list token");

      await input.fill("-list:Frontend");

      await page
        .getByRole("button", {
          name: "Frontend",
          exact: true,
        })
        .click();

      assert.equal(await output.textContent(), "-list:1003");

      console.log("PASS: external negative list token");

      await validateQueryMenus(page, output);
      await validateTouchMenus(page);
      assert.deepEqual(errors, []);

      console.log(
        JSON.stringify({
          viewport,
          status: "passed",
          checks: [
            "react-render",
            "mandatory-pill-metrics",
            "production-token-menu",
            "list-autocomplete",
            "remove-list-token",
            "negative-external-list",
            "append-token",
            "undo",
            "redo",
            "raw-editor",
            "visual-editor",
            "mobile-font-size",
            "native-style-isolation",
            "clear",
            "page-errors",
          ],
        }),
      );
    } catch (error) {
      console.error("[REGRESSION FAILED]", error);
      for (const page of context.pages()) {
        console.error(
          "[FIXTURE HTML]",
          await page
            .locator("#fixture")
            .innerHTML()
            .catch(() => "Fixture unavailable"),
        );
      }
      throw error;
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
