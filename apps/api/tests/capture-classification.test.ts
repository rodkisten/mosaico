import { describe, expect, it } from "vitest";
import {
  mergeCaptureClassification,
  validCaptureClassification,
} from "../src/capture-classification";

describe("capture classification", () => {
  it("accepts legacy omission", () => {
    expect(validCaptureClassification(undefined)).toBe(true);
  });

  it.each(["eligible", "pending"])("accepts %s", (value) => {
    expect(validCaptureClassification(value)).toBe(true);
  });

  it.each([null, "", "unknown", true, 1])(
    "rejects invalid classification %s",
    (value) => {
      expect(validCaptureClassification(value)).toBe(false);
    },
  );

  it("preserves pending duplicates", () => {
    expect(mergeCaptureClassification("pending", "pending")).toBe("pending");
  });

  it("promotes pending candidates", () => {
    expect(mergeCaptureClassification("pending", "eligible")).toBe("eligible");
  });

  it("never downgrades eligible observations", () => {
    expect(mergeCaptureClassification("eligible", "pending")).toBe("eligible");
  });

  it("preserves legacy eligibility", () => {
    expect(mergeCaptureClassification(undefined, "pending")).toBe("eligible");

    expect(mergeCaptureClassification("pending", undefined)).toBe("eligible");
  });
});
