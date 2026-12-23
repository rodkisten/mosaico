import assert from "node:assert/strict";
import { test } from "node:test";
import {
  resolveKeyboardViewport,
  type KeyboardViewportMetrics,
} from "./keyboard-viewport.ts";

const mobile: KeyboardViewportMetrics = {
  layoutHeight: 844,
  visualHeight: 844,
  visualOffsetTop: 0,
  scale: 1,
  editableFocused: true,
  coarsePointer: true,
};

const closed = {
  open: false,
  inset: 0,
};

test("detects a mobile software keyboard", () => {
  assert.deepEqual(
    resolveKeyboardViewport({
      ...mobile,
      visualHeight: 500,
    }),
    {
      open: true,
      inset: 344,
    },
  );
});

test("accounts for visual viewport offset", () => {
  assert.deepEqual(
    resolveKeyboardViewport({
      ...mobile,
      visualHeight: 500,
      visualOffsetTop: 60,
    }),
    {
      open: true,
      inset: 284,
    },
  );
});

test("ignores normal browser toolbar changes", () => {
  assert.deepEqual(
    resolveKeyboardViewport({
      ...mobile,
      visualHeight: 790,
    }),
    closed,
  );
});

test("restores closed state after keyboard dismissal", () => {
  assert.deepEqual(resolveKeyboardViewport(mobile), closed);
});

test("ignores desktop viewport resizing", () => {
  assert.deepEqual(
    resolveKeyboardViewport({
      ...mobile,
      visualHeight: 500,
      coarsePointer: false,
    }),
    closed,
  );
});

test("ignores viewport changes without editable focus", () => {
  assert.deepEqual(
    resolveKeyboardViewport({
      ...mobile,
      visualHeight: 500,
      editableFocused: false,
    }),
    closed,
  );
});

test("ignores pinch zoom", () => {
  assert.deepEqual(
    resolveKeyboardViewport({
      ...mobile,
      visualHeight: 400,
      scale: 2,
    }),
    closed,
  );
});

test("handles landscape viewport dimensions", () => {
  assert.deepEqual(
    resolveKeyboardViewport({
      ...mobile,
      layoutHeight: 390,
      visualHeight: 210,
    }),
    {
      open: true,
      inset: 180,
    },
  );
});

test("rejects invalid viewport measurements", () => {
  for (const visualHeight of [NaN, Infinity, -1, 0]) {
    assert.deepEqual(
      resolveKeyboardViewport({
        ...mobile,
        visualHeight,
      }),
      closed,
    );
  }
});

import { test as viewportRegression } from "node:test";
import { deepStrictEqual as expectViewport } from "node:assert";

viewportRegression("keeps keyboard open when visual viewport pans", () => {
  expectViewport(
    resolveKeyboardViewport({
      layoutHeight: 844,
      visualHeight: 500,
      visualOffsetTop: 250,
      scale: 1,
      editableFocused: true,
      coarsePointer: true,
    }),
    { open: true, inset: 94 },
  );
});

viewportRegression("keeps keyboard open when pan absorbs bottom inset", () => {
  expectViewport(
    resolveKeyboardViewport({
      layoutHeight: 844,
      visualHeight: 500,
      visualOffsetTop: 344,
      scale: 1,
      editableFocused: true,
      coarsePointer: true,
    }),
    { open: true, inset: 0 },
  );
});

viewportRegression("restores closed state when viewport recovers", () => {
  expectViewport(
    resolveKeyboardViewport({
      layoutHeight: 844,
      visualHeight: 844,
      visualOffsetTop: 0,
      scale: 1,
      editableFocused: true,
      coarsePointer: true,
    }),
    { open: false, inset: 0 },
  );
});
