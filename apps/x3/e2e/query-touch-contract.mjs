import assert from "node:assert/strict";

export async function validateTouchMenus(page) {
  const root = page.locator("#x3-root");

  const input = page.getByRole("textbox", {
    name: "Query",
    exact: true,
  });

  const output = page.getByTestId("query-value");

  const viewport = page.viewportSize();

  const coarse = await page.evaluate(
    () => matchMedia("(pointer: coarse)").matches,
  );

  if (viewport.width <= 430) {
    assert.equal(coarse, true, "Mobile touch emulation missing");
  }

  async function expectQuery(value) {
    await page.waitForFunction(
      (expected) =>
        document.querySelector('[data-testid="query-value"]')?.textContent ===
        expected,
      value,
    );

    assert.equal(await output.textContent(), value);
  }

  async function activate(locator) {
    if (coarse) {
      await locator.tap({ timeout: 8000 });
    } else {
      await locator.click({ timeout: 8000 });
    }
  }

  async function clearQuery() {
    const button = root.getByRole("button", {
      name: "Limpar",
      exact: true,
    });

    if ((await output.textContent()) !== "") {
      assert.equal(await button.isEnabled(), true);
      await activate(button);
    }

    await expectQuery("");

    assert.equal(
      await button.isDisabled(),
      true,
      "Empty query must disable clear action",
    );

    console.log("PASS: idempotent query reset");
  }

  async function measure(menu, name) {
    await menu.waitFor({ state: "visible" });

    const result = await menu.evaluate((element) => {
      const rect = element.getBoundingClientRect();

      const items = Array.from(
        element.querySelectorAll(
          '[role="menuitem"],' +
            '[role="menuitemcheckbox"],' +
            '[role="menuitemradio"]',
        ),
      ).map((item) => {
        const box = item.getBoundingClientRect();

        return {
          label: item.textContent.trim(),
          width: box.width,
          height: box.height,
          minHeight: getComputedStyle(item).minHeight,
        };
      });

      return {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        viewportWidth: innerWidth,
        viewportHeight: innerHeight,
        items,
      };
    });

    console.log(
      "[TOUCH MENU METRICS]",
      JSON.stringify({
        name,
        coarse,
        viewport,
        ...result,
      }),
    );

    const tolerance = 2;

    assert.ok(result.x >= -tolerance, `${name}: left viewport collision`);

    assert.ok(result.y >= -tolerance, `${name}: top viewport collision`);

    assert.ok(
      result.x + result.width <= result.viewportWidth + tolerance,
      `${name}: right viewport collision`,
    );

    assert.ok(
      result.y + result.height <= result.viewportHeight + tolerance,
      `${name}: bottom viewport collision`,
    );

    assert.ok(result.items.length > 0, `${name}: no menu items`);

    if (coarse) {
      for (const item of result.items) {
        assert.ok(
          item.height >= 43.5,
          `${name}: touch target too small: ` +
            `${item.label} (${item.height}px)`,
        );
      }
    }

    console.log(`PASS: ${name} viewport containment`);

    if (coarse) {
      console.log(`PASS: ${name} touch targets`);
    }
  }

  await clearQuery();

  await expectQuery("");

  await input.fill("list:1001");
  await input.press("Enter");

  await expectQuery("list:1001");

  const trigger = root.locator('button[title="list:1001"]');

  await activate(trigger);

  const parent = root.locator('[data-slot="dropdown-menu-content"]:visible');

  await measure(parent, "parent");

  await activate(
    parent.getByRole("menuitem", {
      name: "Trocar lista",
    }),
  );

  const child = root.locator('[data-slot="dropdown-menu-sub-content"]:visible');

  await measure(child, "submenu");

  const candidate = child.getByRole("menuitem", {
    name: "React",
    exact: true,
  });

  await activate(candidate);

  await expectQuery("list:1002");

  console.log("PASS: adaptive submenu selection");

  await activate(root.locator('button[title="list:1002"]'));

  await activate(
    parent.getByRole("menuitem", {
      name: "Excluir dos resultados",
    }),
  );

  await expectQuery("-list:1002");

  console.log("PASS: adaptive exclusion action");

  await clearQuery();

  await expectQuery("");

  console.log(
    "PASS: touch and viewport contract",
    JSON.stringify({ viewport, coarse }),
  );
}
