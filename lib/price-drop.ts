/** Price-drop rules of the scheduler. Leaf module: no imports. */

/** A price the store can really mean; 0, negative and NaN are parse misses. */
export function validPrice(v: number | null | undefined): number | null {
  return v != null && Number.isFinite(v) && v > 0 ? v : null;
}

export interface PriceVerdict {
  /** A drop to announce, from `baseline` */
  drop: boolean;
  /** New baseline; undefined keeps the stored one */
  lowest?: number;
  /** The price is suspiciously low: wait for the next check to confirm it */
  suspicious: boolean;
}

/**
 * Judges `price` against the lowest price seen so far. One bogus low price would
 * become the baseline and silence every later alert, so a fall below half of the
 * baseline counts only when the previous check was `suspicious` too.
 */
export function judgePrice(
  price: number,
  baseline: number | null,
  wasSuspicious: boolean,
): PriceVerdict {
  if (baseline == null) {
    return { drop: false, lowest: price, suspicious: false };
  }
  if (price >= baseline) return { drop: false, suspicious: false };
  if (price < baseline / 2 && !wasSuspicious) {
    // Keep the baseline on record: old rows may only have the last price.
    return { drop: false, lowest: baseline, suspicious: true };
  }
  return { drop: true, lowest: price, suspicious: false };
}
