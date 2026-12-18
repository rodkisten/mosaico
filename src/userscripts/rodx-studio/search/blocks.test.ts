import { describe, expect, it } from "vitest";
import { copyFields } from "./blocks.js";
describe("copyFields", () => {
  it("preserves supported fields", () =>
    expect(copyFields({ all: "hello", from: "rod" })).toMatchObject({
      all: "hello",
      from: "rod",
    }));
  it("ignores invalid fields", () =>
    expect(copyFields({ all: 42, unknown: "x" })).toEqual(copyFields(null)));
  it("bounds field length", () =>
    expect(copyFields({ all: "x".repeat(9000) }).all).toHaveLength(8000));
});
