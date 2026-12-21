import { describe, expect, it } from "vitest";
import { reserveBudget, type Budget } from "./policy";

const budget: Budget = {
  remaining: 2,
  resetAt: 100_000,
  cooldownUntil: null,
  probeUntil: null,
};

describe("reserveBudget", () => {
  it("consumes a known budget without overspending", () => {
    const first = reserveBudget(budget, 100);
    const second = reserveBudget(first.budget, 100);
    expect(first.allowed).toBe(true);
    expect(second.budget.remaining).toBe(0);
    expect(reserveBudget(second.budget, 100).allowed).toBe(false);
  });

  it("honors cooldown even after reset", () => {
    const result = reserveBudget(
      { ...budget, cooldownUntil: 200_000 },
      110_000,
    );
    expect(result.retryAt).toBe(200_000);
    expect(result.allowed).toBe(false);
  });

  it("permits one bounded probe after expiration", () => {
    const first = reserveBudget(budget, 100_000);
    expect(first.reason).toBe("probe");
    expect(reserveBudget(first.budget, 100_001).allowed).toBe(false);
    expect(reserveBudget(first.budget, 160_000).allowed).toBe(true);
  });

  it("rejects invalid reservation costs", () => {
    expect(reserveBudget(budget, 100, -1).allowed).toBe(false);
    expect(reserveBudget(budget, 100, 2).allowed).toBe(false);
  });
});
