/**
 * Keep floating UI inside the X3 style and theme boundary.
 * Consumers can still provide an explicit portal container.
 */
export function getX3PortalContainer(): HTMLElement | undefined {
  if (typeof document === "undefined") return undefined;

  return document.getElementById("x3-root") ?? undefined;
}
