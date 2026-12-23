import { describe, expect, it } from "vitest";

import { computeOrderTotals, effectivePriceCents } from "./orderPricing";

describe("effectivePriceCents", () => {
  it("uses a valid discountPrice below the list price", () => {
    expect(effectivePriceCents({ price: 49, discountPrice: 29 })).toBe(2900);
  });

  it("falls back to list price when discount is missing", () => {
    expect(effectivePriceCents({ price: 49, discountPrice: null })).toBe(4900);
    expect(effectivePriceCents({ price: 49, discountPrice: undefined })).toBe(4900);
  });

  it("falls back to list price when discount is not below the price", () => {
    expect(effectivePriceCents({ price: 49, discountPrice: 49 })).toBe(4900);
    expect(effectivePriceCents({ price: 49, discountPrice: 59 })).toBe(4900);
  });

  it("rounds dollars to integer cents", () => {
    expect(effectivePriceCents({ price: 19.99, discountPrice: null })).toBe(1999);
    expect(effectivePriceCents({ price: 10, discountPrice: 0 })).toBe(0);
  });
});

describe("computeOrderTotals", () => {
  it("sums list subtotal, discount savings, and effective total", () => {
    const totals = computeOrderTotals([
      { priceCents: 4900, effectiveCents: 2900, quantity: 2 },
      { priceCents: 1000, effectiveCents: 1000, quantity: 1 },
    ]);
    expect(totals).toEqual({
      subtotalCents: 10800,
      discountCents: 4000,
      totalCents: 6800,
    });
    expect(totals.subtotalCents - totals.discountCents).toBe(totals.totalCents);
  });

  it("multiplies by quantity", () => {
    expect(
      computeOrderTotals([{ priceCents: 500, effectiveCents: 500, quantity: 3 }]),
    ).toEqual({ subtotalCents: 1500, discountCents: 0, totalCents: 1500 });
  });

  it("returns zeros for no lines", () => {
    expect(computeOrderTotals([])).toEqual({
      subtotalCents: 0,
      discountCents: 0,
      totalCents: 0,
    });
  });
});
