/** Restock rules of the scheduler. Leaf module: no imports. */

interface Size {
  label: string;
  inStock: boolean;
}

/** The scraped size row matching the product's target size (case-insensitive). */
export function targetSizeOf<S extends Size>(
  targetSize: string | null,
  sizes: S[],
): S | undefined {
  const want = targetSize?.toLowerCase();
  return want ? sizes.find((s) => s.label.toLowerCase() === want) : undefined;
}

/**
 * Judges a check against the last known state: the stock to record (the target
 * size's if one is set, otherwise the overall status) and whether the product
 * just came back. A target size with no size list at all is a transient parse
 * miss: the last state stays, or the next round would announce a false restock.
 * A non-empty list that lacks the target size still counts as out of stock
 * (some stores drop sold-out sizes from the list), and so does a product the
 * store no longer sells (`gone`), which has no sizes to list.
 */
export function judgeStock(
  product: { targetSize: string | null; lastInStock: boolean | null },
  res: { inStock: boolean; sizes: Size[]; gone?: boolean },
): { inStock: boolean; restocked: boolean } {
  const was = product.lastInStock ?? false;
  let inStock = res.inStock && !res.gone;
  if (product.targetSize && !res.gone) {
    inStock = res.sizes.length
      ? (targetSizeOf(product.targetSize, res.sizes)?.inStock ?? false)
      : was;
  }
  return { inStock, restocked: !was && inStock };
}
