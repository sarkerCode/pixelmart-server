import { describe, expect, it } from "vitest";

import { splitEarnings } from "./earnings";

describe("splitEarnings", () => {
  it("splits a round gross into 10% commission and 90% net", () => {
    expect(splitEarnings(10000)).toEqual({
      gross: 100,
      commission: 10,
      net: 90,
    });
  });

  it("handles zero and tiny gross amounts", () => {
    expect(splitEarnings(0)).toEqual({ gross: 0, commission: 0, net: 0 });
    expect(splitEarnings(1)).toEqual({ gross: 0.01, commission: 0, net: 0.01 });
  });

  it("rounds commission to the cent and keeps net = gross - commission", () => {
    // 105c: 10% = 10.5c -> 11c commission; net is the remainder, never
    // an independently rounded 90% that could over-allocate a cent.
    expect(splitEarnings(105)).toEqual({
      gross: 1.05,
      commission: 0.11,
      net: 0.94,
    });
    expect(splitEarnings(9999)).toEqual({
      gross: 99.99,
      commission: 10,
      net: 89.99,
    });
  });

  it("always sums back to gross exactly in cents", () => {
    for (const grossCents of [0, 1, 5, 99, 105, 999, 12345, 100000]) {
      const split = splitEarnings(grossCents);
      expect(Math.round((split.commission + split.net) * 100)).toBe(grossCents);
      expect(split.gross).toBe(grossCents / 100);
    }
  });
});
