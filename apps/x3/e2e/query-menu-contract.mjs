import { validateFloatingGeometry } from "./query-floating-geometry.mjs";
import assert from "node:assert/strict";

export async function validateQueryMenus(page, output) {
  const root = page.locator("#x3-root");

  const menus = root.locator('[role="menu"]:visible');

  const input = page.getByRole("textbox", {
    name: "Query",
    exact: true,
  });

  async function expectQuery(expected) {
    await page.waitForFunction(
      (value) =>
        document.querySelector('[data-testid="query-value"]')?.textContent ===
        value,
      expected,
    );

    assert.equal(await output.textContent(), expected);
  }

  async function openToken(token) {
    const trigger = root.locator(`button[title="${token}"]`);

    await trigger.click();

    await menus.first().waitFor({
      state: "visible",
    });

    return trigger;
  }

  async function menuItem(name) {
    return root.getByRole("menuitem", {
      name,
      exact: false,
    });
  }

  async function closeMenus() {
    for (let attempt = 0; attempt < 3; attempt++) {
      if ((await menus.count()) === 0) break;

      await page.keyboard.press("Escape");
      await page.waitForTimeout(150);
    }

    await menus.first().waitFor({
      state: "hidden",
    });
  }

  async function clear() {
    await closeMenus();

    // QUERY_CLEAR_IDEMPOTENT
    const clearButton = root.getByRole("button", {
      name: "Limpar",
      exact: true,
    });
    if (await clearButton.isDisabled()) {
      await expectQuery("");
      return;
    }
    await clearButton.click();

    await expectQuery("");
  }

  async function append(term) {
    await input.fill(term);
    await input.press("Enter");
  }

  async function openListSubmenu() {
    const trigger = await menuItem("Trocar lista");

    await trigger.click();

    await page.waitForFunction(
      () =>
        [...document.querySelectorAll('#x3-root [role="menu"]')].filter(
          (element) => element.getClientRects().length > 0,
        ).length >= 2,
    );

    return trigger;
  }

  await clear();

  await append("list:1001");
  await expectQuery("list:1001");

  await openToken("list:1001");
  await openListSubmenu();

  const current = await menuItem("TypeScript");

  assert.equal(
    await current.getAttribute("aria-disabled"),
    "true",
    "Current list must not be selectable",
  );

  console.log("PASS: current list disabled");

  const ancestors = await menus.evaluateAll((elements) =>
    elements.map((element) => {
      const chain = [];
      let node = element;

      while (node && node.id !== "x3-root") {
        const style = getComputedStyle(node);

        chain.push({
          tag: node.tagName,
          slot: node.getAttribute("data-slot"),
          role: node.getAttribute("role"),
          className: node.getAttribute("class"),
          position: style.position,
          zIndex: style.zIndex,
          isolation: style.isolation,
          transform: style.transform,
          pointerEvents: style.pointerEvents,
        });

        node = node.parentElement;
      }

      return chain;
    }),
  );

  console.log("[MENU ANCESTOR TRACE]", JSON.stringify(ancestors));

  const geometry = await menus.evaluateAll((elements) =>
    elements.map((element) => {
      const rect = element.getBoundingClientRect();

      const positioner = element.closest('[role="presentation"]');

      if (!positioner || !positioner.closest("#x3-root")) {
        throw new Error("Menu positioner missing from X3 portal");
      }

      const positionerStyle = getComputedStyle(positioner);

      if (
        positionerStyle.position !== "absolute" &&
        positionerStyle.position !== "fixed"
      ) {
        throw new Error("Menu positioner is not positioned");
      }

      const zIndex = Number(positionerStyle.zIndex);

      return {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        zIndex,
      };
    }),
  );

  console.log("[NESTED MENU GEOMETRY]", JSON.stringify(geometry));

  assert.ok(geometry.every((menu) => menu.width > 0 && menu.height > 0));

  const levels = geometry
    .map((menu) => menu.zIndex)
    .filter((value) => Number.isFinite(value));

  assert.ok(levels.includes(10001), "Parent menu stacking level missing");

  assert.ok(levels.includes(10002), "Submenu stacking level missing");

  console.log("PASS: nested portal stacking");

  const parentMenu = root.locator(
    '[data-slot="dropdown-menu-content"]:visible',
  );

  const childMenu = root.locator(
    '[data-slot="dropdown-menu-sub-content"]:visible',
  );

  async function positionerLevel(menu) {
    return menu.evaluate((element) => {
      const positioner = element.closest('[role="presentation"]');

      if (!positioner) {
        throw new Error("Missing positioner");
      }

      return Number(getComputedStyle(positioner).zIndex);
    });
  }

  assert.equal(await positionerLevel(parentMenu), 10001);

  assert.equal(await positionerLevel(childMenu), 10002);

  console.log("PASS: exact parent and child stacking");

  const candidate = childMenu.getByRole("menuitem", {
    name: "React",
    exact: true,
  });

  await candidate.scrollIntoViewIfNeeded();

  await page.waitForFunction(() => {
    const submenu = document.querySelector(
      '#x3-root [data-slot="dropdown-menu-sub-content"]',
    );

    const item = [
      ...(submenu?.querySelectorAll('[role="menuitem"]') ?? []),
    ].find((element) => element.textContent.trim() === "React");

    if (!item) return false;

    const rect = item.getBoundingClientRect();

    if (!rect.width || !rect.height) {
      return false;
    }

    const hit = document.elementFromPoint(
      rect.x + rect.width / 2,
      rect.y + rect.height / 2,
    );

    return Boolean(hit && item.contains(hit));
  });

  console.log("PASS: submenu hit testing");

  await (await menuItem("React")).click();

  await expectQuery("list:1002");
  await closeMenus();

  console.log("PASS: list replacement");

  await openToken("list:1002");

  await (await menuItem("Excluir dos resultados")).click();

  await expectQuery("-list:1002");
  await closeMenus();

  console.log("PASS: exclusion action");

  await openToken("-list:1002");
  await openListSubmenu();

  await (await menuItem("Frontend")).click();

  await expectQuery("-list:1003");
  await closeMenus();

  console.log("PASS: negative list replacement");

  await openToken("-list:1003");

  await (await menuItem("Incluir nos resultados")).click();

  await expectQuery("list:1003");
  await closeMenus();

  console.log("PASS: inclusion action");

  await openToken("list:1003");

  await (await menuItem("Adicionar aos favoritos")).click();

  await closeMenus();
  await openToken("list:1003");

  await (
    await menuItem("Remover dos favoritos")
  ).waitFor({
    state: "visible",
  });

  console.log("PASS: favorite state updated");

  await (await menuItem("Remover dos favoritos")).click();

  await closeMenus();
  await openToken("list:1003");

  await (
    await menuItem("Adicionar aos favoritos")
  ).waitFor({
    state: "visible",
  });

  await closeMenus();

  console.log("PASS: favorite removal");

  const trigger = root.locator('button[title="list:1003"]');

  await trigger.focus();
  await page.keyboard.press("Enter");

  await menus.first().waitFor({
    state: "visible",
  });

  await page.keyboard.press("ArrowDown");

  const focus = await page.evaluate(() => ({
    role: document.activeElement?.getAttribute("role"),
    insideMenu: Boolean(document.activeElement?.closest('[role="menu"]')),
  }));

  assert.ok(focus.insideMenu, "Keyboard focus must remain inside menu");

  await closeMenus();

  console.log("PASS: keyboard menu navigation");

  const restored = await trigger.evaluate(
    (element) => document.activeElement === element,
  );

  assert.equal(restored, true, "Escape must restore trigger focus");

  console.log("PASS: Escape restores focus");

  await openToken("list:1003");

  await (await menuItem("Remover da query")).click();

  await expectQuery("");
  await closeMenus();

  console.log("PASS: remove from token menu");

  await append("#typescript");
  await append("#react");

  const implicit = root.getByRole("button", {
    name: "AND",
    exact: true,
  });

  await implicit.click();

  await expectQuery("#typescript OR #react");

  const explicit = root.getByRole("button", {
    name: "OR",
    exact: true,
  });

  await explicit.click();

  await expectQuery("#typescript AND #react");

  console.log("PASS: implicit and explicit operators");

  await root
    .getByRole("button", {
      name: "Remover AND",
      exact: true,
    })
    .click();

  await expectQuery("#typescript #react");

  assert.equal(await root.locator("[data-implicit-operator]").count(), 1);

  console.log("PASS: explicit AND removal");

  await input.press("Backspace");
  await expectQuery("#typescript");

  await input.press("Backspace");
  await expectQuery("");

  console.log("PASS: repeated empty-input Backspace");

  await root
    .getByRole("button", {
      name: "Desfazer",
      exact: true,
    })
    .click();

  await expectQuery("#typescript");

  await root
    .getByRole("button", {
      name: "Refazer",
      exact: true,
    })
    .click();

  await expectQuery("");

  console.log("PASS: Backspace undo and redo");

  await append("#typescript");

  await input.fill("react");
  await input.press("Backspace");

  assert.equal(await input.inputValue(), "reac");
  await expectQuery("#typescript");

  console.log("PASS: native text deletion preserved");

  await clear();

  await append("(");
  await append("#typescript");
  await append("OR");
  await append("#react");
  await append(")");

  await expectQuery("( #typescript OR #react )");

  await root
    .getByRole("button", {
      name: "Remover OR",
      exact: true,
    })
    .click();

  await expectQuery("( #typescript #react )");

  await root
    .getByRole("button", {
      name: "Remover (",
      exact: true,
    })
    .click();

  await expectQuery("#typescript #react )");

  await root
    .getByRole("button", {
      name: "Remover )",
      exact: true,
    })
    .click();

  await expectQuery("#typescript #react");

  console.log("PASS: OR and parentheses removal");

  await clear();

  await append("NOT");
  await append("#typescript");

  await root
    .getByRole("button", {
      name: "Remover NOT",
      exact: true,
    })
    .click();

  await expectQuery("#typescript");

  console.log("PASS: NOT removal");

  await clear();

  async function validateInlineEditing() {
    await clear();

    await append("#typescript");
    await append("OR");
    await append("#react");

    const original = "#typescript OR #react";
    const changed = "#frontend OR #react";

    await expectQuery(original);

    async function editFirstToken() {
      await openToken("#typescript");
      await (await menuItem("Editar termo")).click();

      await page.waitForFunction(() => {
        const element = document.activeElement;

        return (
          element instanceof HTMLInputElement && element.value === "#typescript"
        );
      });

      return page.locator("input:focus");
    }

    const editor = await editFirstToken();

    const position = await editor.evaluate((element) => {
      const next = document.querySelector('#x3-root button[title="#react"]');

      return {
        originalPillRemoved: !document.querySelector(
          '#x3-root button[title="#typescript"]',
        ),
        beforeNextToken: Boolean(
          next &&
          element.compareDocumentPosition(next) &
            Node.DOCUMENT_POSITION_FOLLOWING,
        ),
      };
    });

    assert.equal(position.originalPillRemoved, true);
    assert.equal(position.beforeNextToken, true);

    console.log("PASS: editor replaces selected pill in place");

    await editor.fill("#frontend");

    await expectQuery(original);

    console.log("PASS: draft does not mutate committed query");

    await editor.press("Enter");

    await expectQuery(changed);

    console.log("PASS: exact inline replacement");

    await root
      .getByRole("button", {
        name: "Desfazer",
        exact: true,
      })
      .click();

    await expectQuery(original);

    await root
      .getByRole("button", {
        name: "Refazer",
        exact: true,
      })
      .click();

    await expectQuery(changed);

    await root
      .getByRole("button", {
        name: "Desfazer",
        exact: true,
      })
      .click();

    await expectQuery(original);

    console.log("PASS: inline undo and redo");

    const cancelled = await editFirstToken();

    await cancelled.fill("#cancelled");
    await cancelled.press("Escape");

    await expectQuery(original);

    await root
      .locator('button[title="#typescript"]')
      .waitFor({ state: "visible" });

    console.log("PASS: inline cancellation preserves query");

    const contextual = await editFirstToken();

    await contextual.fill("#type");

    const panel = root.locator("[data-query-inline-suggestions]");

    await panel.waitFor({ state: "visible" });

    assert.equal(
      await panel
        .getByRole("button", {
          name: "#typescript",
          exact: true,
        })
        .count(),
      1,
    );

    await expectQuery(original);

    const suggestion = panel.getByRole("button", {
      name: "#typescript",
      exact: true,
    });

    assert.equal((await suggestion.innerText()).trim(), "typescript");

    const suggestionMetrics = await suggestion.evaluate((element) => ({
      height: element.getBoundingClientRect().height,
      coarse: matchMedia("(pointer: coarse)").matches,
    }));

    assert.ok(suggestionMetrics.height >= (suggestionMetrics.coarse ? 44 : 28));

    console.log("PASS: accessible hashtag without duplicate glyph");
    console.log("PASS: adaptive suggestion touch target");

    await validateFloatingGeometry(page);

    await contextual.press("ArrowDown");
    await contextual.press("Enter");

    await expectQuery(original);

    console.log("PASS: contextual keyboard autocomplete");

    const listEditor = await editFirstToken();

    await listEditor.fill("list:Frontend");

    await panel
      .getByRole("button", {
        name: "Frontend",
        exact: true,
      })
      .click();

    await expectQuery("list:1003 OR #react");

    console.log("PASS: contextual list selection");

    await root
      .getByRole("button", {
        name: "Desfazer",
        exact: true,
      })
      .click();

    await expectQuery(original);

    const saveEditor = await editFirstToken();

    await saveEditor.fill("#frontend");

    await root
      .getByRole("button", {
        name: "Salvar termo",
        exact: true,
      })
      .click();

    await expectQuery(changed);

    console.log("PASS: contextual save action");

    await root
      .getByRole("button", {
        name: "Desfazer",
        exact: true,
      })
      .click();

    await expectQuery(original);

    const cancelEditor = await editFirstToken();

    await cancelEditor.fill("#cancelled");

    await root
      .getByRole("button", {
        name: "Cancelar edição",
        exact: true,
      })
      .click();

    await expectQuery(original);

    console.log("PASS: contextual cancel action");

    await clear();
  }

  await validateInlineEditing();

  console.log("PASS: production menu contract");
}
