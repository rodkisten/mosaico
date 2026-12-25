export type LaunchPosition = {
  x: number;
  y: number;
};

export const DEFAULT_LAUNCH_POSITION: LaunchPosition = {
  x: 0.5,
  y: 0.5,
};

function unit(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(1, Math.max(0, value))
    : fallback;
}

export function normalizeLaunchPosition(value: unknown): LaunchPosition {
  const input =
    value && typeof value === "object"
      ? (value as Partial<LaunchPosition>)
      : {};

  return {
    x: unit(input.x, DEFAULT_LAUNCH_POSITION.x),
    y: unit(input.y, DEFAULT_LAUNCH_POSITION.y),
  };
}

export function decodeLaunchPosition(raw: string | null): LaunchPosition {
  try {
    return normalizeLaunchPosition(raw === null ? null : JSON.parse(raw));
  } catch {
    return { ...DEFAULT_LAUNCH_POSITION };
  }
}

export function moveLaunchPosition(
  origin: LaunchPosition,
  dx: number,
  dy: number,
  width: number,
  height: number,
): LaunchPosition {
  return normalizeLaunchPosition({
    x: origin.x + dx / Math.max(1, width),
    y: origin.y + dy / Math.max(1, height),
  });
}

export function isLaunchDrag(dx: number, dy: number) {
  return Math.hypot(dx, dy) >= 7;
}
