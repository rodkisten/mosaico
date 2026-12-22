import { describe, expect, it } from "vitest";
import {
  CAPTURE_TIMEOUT_MS,
  createPrismaUnixRequest,
  resolvePrismaTimeout,
} from "./prisma-unix-client";

describe("Prisma operation timeouts", () => {
  it.each([
    "mosaico.list.identity",
    "mosaico.list.inspect",
    "mosaico.list.add",
  ] as const)("preserves timeout for %s", (operation) => {
    expect(resolvePrismaTimeout(operation)).toBe(35_000);
  });

  it("extends capture timeout", () => {
    expect(resolvePrismaTimeout("mosaico.capture.run")).toBe(
      CAPTURE_TIMEOUT_MS,
    );
  });

  it("preserves custom list timeout", () => {
    expect(resolvePrismaTimeout("mosaico.list.inspect", 5000)).toBe(5000);
  });

  it("preserves larger capture timeout", () => {
    expect(resolvePrismaTimeout("mosaico.capture.run", 200_000)).toBe(200_000);
  });

  it("enforces minimum capture timeout", () => {
    expect(resolvePrismaTimeout("mosaico.capture.run", 1000)).toBe(
      CAPTURE_TIMEOUT_MS,
    );
  });

  it.each([0, -1, NaN, Infinity, 1.5, 300_001])(
    "rejects invalid timeout %s",
    (timeout) => {
      expect(() =>
        resolvePrismaTimeout("mosaico.capture.run", timeout),
      ).toThrow("INVALID_TIMEOUT");
    },
  );

  it("validates timeout before opening socket", () => {
    expect(() => createPrismaUnixRequest("/tmp/prisma.sock", 0)).toThrow(
      "INVALID_TIMEOUT",
    );
  });
});
