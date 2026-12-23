/**
 * Pure seller-earnings split (extracted from stats.controller for unit
 * tests, B6): platform commission is 10% of gross rounded to the cent,
 * and the seller net is gross − commission, so the two parts always sum
 * exactly to gross (rounding the 90% independently could over-allocate
 * by a cent on odd amounts).
 */
export interface EarningsSplit {
  /** Gross in dollars (grossCents / 100). */
  gross: number;
  /** 10% platform commission in dollars, rounded to the cent. */
  commission: number;
  /** 90% seller net in dollars; gross − commission. */
  net: number;
}

export function splitEarnings(grossCents: number): EarningsSplit {
  const commissionCents = Math.round(grossCents * 0.1);
  return {
    gross: grossCents / 100,
    commission: commissionCents / 100,
    net: (grossCents - commissionCents) / 100,
  };
}
