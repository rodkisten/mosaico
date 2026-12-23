export type KeyboardViewportMetrics = {
  layoutHeight: number;
  visualHeight: number;
  visualOffsetTop: number;
  scale: number;
  editableFocused: boolean;
  coarsePointer: boolean;
};

export type KeyboardViewportState = {
  open: boolean;
  inset: number;
};

export function resolveKeyboardViewport({
  layoutHeight,
  visualHeight,
  visualOffsetTop,
  scale,
  editableFocused,
  coarsePointer,
}: KeyboardViewportMetrics): KeyboardViewportState {
  const closed = {
    open: false,
    inset: 0,
  };

  if (
    !editableFocused ||
    !coarsePointer ||
    !Number.isFinite(layoutHeight) ||
    !Number.isFinite(visualHeight) ||
    !Number.isFinite(visualOffsetTop) ||
    !Number.isFinite(scale) ||
    layoutHeight <= 0 ||
    visualHeight <= 0 ||
    Math.abs(scale - 1) > 0.05
  ) {
    return closed;
  }

  const reduction = Math.max(0, layoutHeight - visualHeight);
  const inset = Math.max(0, reduction - Math.max(0, visualOffsetTop));

  const threshold = Math.max(100, layoutHeight * 0.15);

  if (reduction < threshold) {
    return closed;
  }

  return {
    open: true,
    inset: Math.round(inset),
  };
}
