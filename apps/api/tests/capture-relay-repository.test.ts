import { describe, expect, it } from "vitest";
import { captureState } from "../src/capture-relay-repository";

describe("capture relay state", () => {
  it.each(["queued", "processing", "retry"] as const)(
    "does not confirm %s as sent",
    (status) => {
      expect(captureState(status)).toBe("sending");
    },
  );

  it("confirms explicit delivery", () => {
    expect(captureState("sent")).toBe("sent");
  });

  it("preserves uncertainty", () => {
    expect(captureState("uncertain")).toBe("uncertain");
  });

  it.each(["failed", "cancelled"] as const)(
    "preserves terminal %s",
    (status) => {
      expect(captureState(status)).toBe("failed");
    },
  );
});
