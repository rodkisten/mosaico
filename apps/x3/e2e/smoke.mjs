import { channelIdentity } from "../release/identity.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const identity = channelIdentity(process.env.X3_RELEASE_BRANCH ?? "main");

const file =
  process.env.X3_LOCAL_PREVIEW === "1"
    ? identity.file.replace(".user.js", ".preview.user.js")
    : identity.file;

const target = new URL("https://x.com/home");

if (!identity.stable) {
  target.searchParams.set("x3-channel", identity.branch);
}

const bundle = await readFile(new URL("../" + file, import.meta.url), "utf8");
const browser = await chromium.launch({ headless: true });
try {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    const context = await browser.newContext({
      viewport,
      serviceWorkers: "block",
      reducedMotion: "reduce",
    });
    try {
      // All requests are intercepted. No real account or external mutations.
      await context.route("**/*", async (route) => {
        if (
          route.request().isNavigationRequest() &&
          route.request().url() === target.href
        ) {
          await route.fulfill({
            contentType: "text/html",
            body: '<!doctype html><html><head></head><body><main><button id="native">Native</button></main></body></html>',
          });
        } else {
          await route.abort();
        }
      });
      await context.addInitScript({ content: bundle });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", () => errors.push("pageerror"));
      await page.goto(target.href);
      const launch = page.getByRole("button", { name: "X3 settings" });
      await launch.waitFor({ timeout: 15000 });
      assert.equal(await page.locator("#x3-root").count(), 1);
      assert.equal(
        await page
          .locator("#x3-root")
          .evaluate(
            (el) =>
              el.shadowRoot === null &&
              !!el.querySelector("[data-testid=x3-launch]"),
          ),
        true,
      );
      assert.equal(
        await page
          .locator("#native")
          .evaluate((el) => getComputedStyle(el).borderTopStyle),
        "outset",
      );
      await launch.click();
      await page.getByRole("dialog").waitFor();
      for (const name of [
        "Busca",
        "Listas",
        "Mosaico",
        "Relay",
        "Debug",
        "Ajustes",
        "Debug",
      ]) {
        const tab = page.getByRole("tab", {
          name: name === "Relay" ? /^Relay/ : name,
          exact: name !== "Relay",
        });
        await tab.click();
        const state = await page.getByTestId("x3-dialog").evaluate((el) => ({
          open: el.open,
          tabs: Array.from(el.querySelectorAll("[role=tab]"), (t) => ({
            name: t.textContent?.trim(),
            selected: t.getAttribute("aria-selected"),
          })),
        }));
        assert.equal(
          state.open,
          true,
          JSON.stringify({ viewport, name, state }),
        );
        assert.equal(
          await tab.getAttribute("aria-selected", { timeout: 3000 }),
          "true",
          JSON.stringify(state),
        );
        assert.equal(await page.getByTestId("x3-dialog").isVisible(), true);
        const panel = page.getByRole("tabpanel");
        assert.equal(await panel.count(), 1);
        if (name === "Relay") {
          for (const label of [
            "Ativar Relay",
            "Curtir",
            "Repostar",
            "Salvar",
          ]) {
            assert.equal(
              await panel
                .getByRole("switch", { name: label, exact: true })
                .count(),
              1,
            );
          }
        }
        if (name === "Mosaico") {
          assert.equal(
            await panel
              .getByRole("switch", {
                name: "Sincronização automática",
                exact: true,
              })
              .count(),
            1,
          );
          assert.equal(
            await panel
              .getByRole("combobox", {
                name: "Intervalo de sincronização",
                exact: true,
              })
              .count(),
            1,
          );
        }
        const close = page.getByTestId("x3-close");
        const before = await close.boundingBox();
        await panel.evaluate((el) => {
          el.scrollTop = el.scrollHeight;
        });
        const after = await close.boundingBox();
        assert.ok(before && after);
        assert.ok(
          Math.abs(before.y - after.y) < 1,
          `${name}: header moved while scrolling`,
        );
        assert.equal(await close.isVisible(), true);
      }
      assert.equal(
        await page.getByRole("dialog").isVisible(),
        true,
        "Debug tab must not dismiss dialog",
      );
      await page.getByRole("tab", { name: "Ajustes" }).click();
      const toggle = page.getByRole("switch", { name: /Remove Grok/ });
      const initial = await toggle.isChecked();
      await toggle.click();
      assert.equal(await toggle.isChecked(), !initial);
      await page
        .getByRole("button", { name: "Fechar X3", exact: true })
        .click();
      assert.equal(await page.getByRole("dialog").isVisible(), false);
      await launch.click();
      await page.mouse.click(5, 5);
      assert.equal(
        await page.getByTestId("x3-dialog").isVisible(),
        false,
        "Backdrop must dismiss dialog",
      );
      await launch.click();
      await page.keyboard.press("Escape");
      assert.equal(await page.getByTestId("x3-dialog").isVisible(), false);
      assert.deepEqual(errors, []);
      console.log(
        JSON.stringify({
          viewport,
          status: "passed",
          checks: [
            "mount",
            "dialog",
            "six-tabs",
            "sticky-header",
            "toggle",
            "close",
            "page-errors",
          ],
        }),
      );
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
