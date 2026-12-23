import type { IProduct } from "../product/product.model";

/**
 * Pure order pricing (extracted from order.controller for unit tests,
 * B6 — no DB/config imports so it loads anywhere). All money math is
 * integer cents: subtotal uses list prices, discount is the summed
 * discountPrice savings, total is the effective amount.
 */

/** Effective unit price: a valid discountPrice (< price) wins, else price. */
export function effectivePriceCents(product: Pick<IProduct, "price" | "discountPrice">): number {
  const effective =
    product.discountPrice != null && product.discountPrice < product.price
      ? product.discountPrice
      : product.price;
  return Math.round(effective * 100);
}

export interface PricingLine {
  priceCents: number;
  effectiveCents: number;
  quantity: number;
}

export interface OrderTotals {
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
}

/** Sums line prices into order totals (integer cents throughout). */
export function computeOrderTotals(lines: PricingLine[]): OrderTotals {
  let subtotalCents = 0;
  let discountCents = 0;
  let totalCents = 0;
  for (const line of lines) {
    subtotalCents += line.priceCents * line.quantity;
    discountCents += (line.priceCents - line.effectiveCents) * line.quantity;
    totalCents += line.effectiveCents * line.quantity;
  }
  return { subtotalCents, discountCents, totalCents };
}
