export type CaptureClassification = "eligible" | "pending";

export function validCaptureClassification(value: unknown): boolean {
  return value === undefined || value === "eligible" || value === "pending";
}

export function mergeCaptureClassification(
  previous: CaptureClassification | undefined,
  incoming: CaptureClassification | undefined,
): CaptureClassification {
  return previous === "pending" && incoming === "pending"
    ? "pending"
    : "eligible";
}
