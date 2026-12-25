import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_LAUNCH_POSITION,
  decodeLaunchPosition,
  normalizeLaunchPosition,
  moveLaunchPosition,
  isLaunchDrag,
} from "../src/launch-position.ts";

test("launch starts at center", () => {
  assert.deepEqual(decodeLaunchPosition(null), DEFAULT_LAUNCH_POSITION);
});

test("invalid persistence returns center", () => {
  assert.deepEqual(decodeLaunchPosition("{"), DEFAULT_LAUNCH_POSITION);
});

test("persisted position is restored", () => {
  assert.deepEqual(decodeLaunchPosition('{"x":0.2,"y":0.8}'), {
    x: 0.2,
    y: 0.8,
  });
});

test("coordinates are clamped", () => {
  assert.deepEqual(normalizeLaunchPosition({ x: -1, y: 4 }), { x: 0, y: 1 });
});

test("nonfinite coordinates use defaults", () => {
  assert.deepEqual(
    normalizeLaunchPosition({ x: Infinity, y: NaN }),
    DEFAULT_LAUNCH_POSITION,
  );
});

test("drag uses normalized viewport coordinates", () => {
  assert.deepEqual(
    moveLaunchPosition(DEFAULT_LAUNCH_POSITION, 100, -50, 400, 200),
    { x: 0.75, y: 0.25 },
  );
});

test("drag cannot leave the region", () => {
  assert.deepEqual(
    moveLaunchPosition(DEFAULT_LAUNCH_POSITION, 900, -900, 400, 200),
    { x: 1, y: 0 },
  );
});

test("small pointer movement remains a tap", () => {
  assert.equal(isLaunchDrag(3, 3), false);
  assert.equal(isLaunchDrag(7, 0), true);
});

test("position remains valid for collapsed viewport", () => {
  assert.deepEqual(moveLaunchPosition(DEFAULT_LAUNCH_POSITION, 10, -10, 0, 0), {
    x: 1,
    y: 0,
  });
});
