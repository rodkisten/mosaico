import assert from "node:assert/strict";

export async function validateFloatingGeometry(page) {
  const panel = page.locator("#x3-root [data-query-inline-suggestions]");

  await panel.waitFor({ state: "visible" });

  const geometry = await panel.evaluate((element) => {
    const popup = element.closest('[data-slot="popover-content"]');

    const editor = document.querySelector("[data-query-inline-editor]");

    if (!popup || !editor) {
      throw new Error("Floating geometry elements missing");
    }

    const bounds = popup.getBoundingClientRect();
    const anchor = editor.getBoundingClientRect();
    const viewport = window.visualViewport;

    return {
      portaled: !editor.contains(element),
      focused: editor.contains(document.activeElement),
      left: bounds.left,
      right: bounds.right,
      top: bounds.top,
      bottom: bounds.bottom,
      width: bounds.width,
      height: bounds.height,
      viewportWidth: viewport?.width ?? innerWidth,
      viewportHeight: viewport?.height ?? innerHeight,
      viewportLeft: viewport?.offsetLeft ?? 0,
      viewportTop: viewport?.offsetTop ?? 0,
      anchorTop: anchor.top,
      anchorBottom: anchor.bottom,
    };
  });

  assert.equal(geometry.portaled, true);
  assert.equal(geometry.focused, true);
  assert.ok(geometry.width > 0);
  assert.ok(geometry.height > 0);

  const tolerance = 3;

  assert.ok(
    geometry.left >= geometry.viewportLeft - tolerance,
    JSON.stringify(geometry),
  );

  assert.ok(
    geometry.right <=
      geometry.viewportLeft + geometry.viewportWidth + tolerance,
    JSON.stringify(geometry),
  );

  assert.ok(
    geometry.top >= geometry.viewportTop - tolerance,
    JSON.stringify(geometry),
  );

  assert.ok(
    geometry.bottom <=
      geometry.viewportTop + geometry.viewportHeight + tolerance,
    JSON.stringify(geometry),
  );

  assert.ok(
    geometry.top >= geometry.anchorBottom - tolerance ||
      geometry.bottom <= geometry.anchorTop + tolerance,
    JSON.stringify(geometry),
  );

  console.log("PASS: floating geometry", JSON.stringify(geometry));
}
