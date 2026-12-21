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
            body: '<!doctype html><html><head><style>body button { border-radius: 0; } body input, body select { font-size: 10px; border: 0; padding: 0; min-height: 10px; }</style></head><body style="background:#000;color:#e7e9ea"><main><button id="native">Native</button></main></body></html>',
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
      assert.equal(
        await page.locator("#x3-root").getAttribute("data-theme"),
        "dark",
      );
      await page.evaluate(() => {
        document.body.style.backgroundColor = "#fff";
        document.body.style.color = "#0f1419";
      });
      await page.waitForFunction(
        () => document.getElementById("x3-root")?.dataset.theme === "light",
      );
      await page.evaluate(() => {
        document.body.style.backgroundColor = "#000";
        document.body.style.color = "#e7e9ea";
      });
      await page.waitForFunction(
        () => document.getElementById("x3-root")?.dataset.theme === "dark",
      );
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
        if (name === "Debug") {
          await page.evaluate(() =>
            window.dispatchEvent(
              new ErrorEvent("error", {
                message: "X3 smoke diagnostic HTTP 429",
              }),
            ),
          );
          const card = panel
            .locator(".x3-diagnostic-card")
            .filter({ hasText: "X3 smoke diagnostic HTTP 429" })
            .first();
          await card.waitFor({ timeout: 5000 });
          assert.equal(await card.getAttribute("data-severity"), "error");
          assert.match(await card.innerText(), /não force novas tentativas/);
          assert.equal(
            await card.evaluate((el) => getComputedStyle(el).borderLeftWidth),
            "3px",
          );
          await panel.getByRole("button", { name: /Atenção/ }).click();
          assert.equal(await card.count(), 0);
          await panel.getByRole("button", { name: /Falhas/ }).click();
          await card.waitFor();
          if ((await card.locator("details").getAttribute("open")) === null)
            await card.getByText(/Detalhes técnicos/).click();
          assert.equal(await card.locator("details").getAttribute("open"), "");
          await panel.getByRole("button", { name: "Rede técnica" }).click();
          await panel.getByRole("button", { name: "Somente falhas" }).waitFor();
          await panel
            .getByRole("button", { name: "Diagnóstico", exact: true })
            .click();
        }
        if (name === "Relay") {
          await panel.getByText(/^Configurações ·/).click();
          const input = panel.getByRole("textbox", { name: "URL do Relay" });
          const style = await input.evaluate((el) => {
            const css = getComputedStyle(el);
            return {
              size: css.fontSize,
              border: css.borderTopWidth,
              height: el.getBoundingClientRect().height,
              radius: css.borderRadius,
            };
          });
          assert.equal(style.size, "16px");
          assert.equal(style.border, "1px");
          assert.ok(style.height >= 44);
          assert.equal(style.radius, "10px");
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
      const toggle = page.getByRole("switch", { name: /Remover Grok/ });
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
      // Seed only synthetic local data. The browser stays offline.
      const dbName = identity.stable ? "x3-lists" : "x3-lists--" + identity.id;
      await page.evaluate(async (name) => {
        const db = await new Promise((resolve, reject) => {
          const request = indexedDB.open(name, 1);
          request.onupgradeneeded = () =>
            request.result.createObjectStore("cache");
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        try {
          const mine = [
            {
              id: "101",
              name: "Fixture own A",
              ownerId: "1001",
              ownership: "owned",
              memberCount: 42,
            },
            {
              id: "102",
              name: "Fixture own B",
              ownerId: "1001",
              ownership: "owned",
              memberCount: 3,
            },
          ];
          const external = {
            id: "103",
            name: "Fixture external",
            ownerId: "2002",
            ownership: "external",
            followed: true,
          };
          const second = {
            id: "201",
            name: "Fixture second account",
            ownerId: "2002",
            ownership: "owned",
          };
          await new Promise((resolve, reject) => {
            const tx = db.transaction("cache", "readwrite");
            const cache = tx.objectStore("cache");
            cache.put([...mine, external], "1001:lists");
            cache.put(mine, "1001:confirmed-owned-lists");
            cache.put([second], "2002:lists");
            cache.put([second], "2002:confirmed-owned-lists");
            tx.oncomplete = resolve;
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error);
          });
        } finally {
          db.close();
        }
      }, dbName);
      async function openAccount(account) {
        await context.addCookies([
          { name: "twid", value: "u=" + account, url: "https://x.com" },
        ]);
        await page.goto("about:blank");
        await page.goto(target.href);
        await launch.waitFor();
        const dialog = page.getByTestId("x3-dialog");
        if (!(await dialog.isVisible())) await launch.click();
        await page.getByRole("tab", { name: "Listas", exact: true }).click();
        return page.getByRole("combobox", {
          name: "Destino padrão",
          exact: true,
        });
      }
      const destination = await openAccount("1001");
      await destination
        .locator('option[value="101"]')
        .waitFor({ state: "attached" });
      assert.deepEqual(
        await destination
          .locator("option")
          .evaluateAll((options) => options.map((option) => option.value)),
        ["", "101", "102"],
      );
      assert.equal(
        await page.getByRole("button", { name: /Fixture external/ }).count(),
        0,
      );
      assert.equal(
        await page
          .getByRole("button", { name: /Fixture own A.*42 membros no X/ })
          .count(),
        1,
      );
      await destination.selectOption("102");
      await page.waitForFunction(async (name) => {
        const db = await new Promise((resolve, reject) => {
          const request = indexedDB.open(name, 1);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        try {
          return await new Promise((resolve, reject) => {
            const request = db
              .transaction("cache")
              .objectStore("cache")
              .get("1001:default-list-target");
            request.onsuccess = () => resolve(request.result === "102");
            request.onerror = () => reject(request.error);
          });
        } finally {
          db.close();
        }
      }, dbName);
      await openAccount("1001");
      await page.waitForFunction(
        () =>
          document.querySelector('select[aria-label="Destino padrão"]')
            ?.value === "102",
      );
      const other = await openAccount("2002");
      await other.locator('option[value="201"]').waitFor({ state: "attached" });
      assert.deepEqual(
        await other
          .locator("option")
          .evaluateAll((options) => options.map((option) => option.value)),
        ["", "201"],
      );
      assert.equal(await other.inputValue(), "");
      await openAccount("1001");
      await page.waitForFunction(
        () =>
          document.querySelector('select[aria-label="Destino padrão"]')
            ?.value === "102",
      );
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
            "owned-destinations",
            "destination-persistence",
            "account-isolation",
            "host-reset-isolation",
            "theme-switch",
            "touch-field-size",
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
