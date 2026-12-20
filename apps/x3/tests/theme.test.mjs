import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveX3Theme } from "../src/theme.ts";

test("detects both X light and dark backgrounds", () => {
  assert.equal(
    resolveX3Theme("rgb(255, 255, 255)", "transparent", "rgb(0, 0, 0)", true)
      .mode,
    "light",
  );
  assert.equal(
    resolveX3Theme("rgb(0, 0, 0)", "transparent", "rgb(255, 255, 255)", false)
      .mode,
    "dark",
  );
});
test("transparent body inherits document background", () => {
  const theme = resolveX3Theme(
    "rgba(0, 0, 0, 0)",
    "rgb(21, 32, 43)",
    "rgb(231, 233, 234)",
    false,
  );
  assert.equal(theme.mode, "dark");
  assert.equal(theme.background, "rgb(21, 32, 43)");
});
test("transparent document uses system preference and readable fallback", () => {
  assert.deepEqual(
    resolveX3Theme("rgba(0, 0, 0, 0)", "transparent", "rgb(0, 0, 0)", true),
    { mode: "dark", background: "#000", foreground: "#e7e9ea" },
  );
  assert.equal(
    resolveX3Theme("transparent", "transparent", "rgb(0, 0, 0)", false).mode,
    "light",
  );
});
