/** Tells a product page from a store's refusal. Leaf module: no imports. */

/**
 * Returns the page script's result, or throws when the page can't be the
 * product: a block page (HTTP 403, 429 or a server error) or a page without any
 * product data (a bare page title is none). Both would otherwise be recorded as "sold out", and the next
 * good check would then announce a restock that never happened. A 404 passes:
 * the product is gone, which is news.
 */
export function assertProductPage(status: number, raw: unknown): unknown {
  if (status === 403 || status === 429 || status >= 500) {
    throw new Error(`The store refused the page (HTTP ${status}).`);
  }
  if (status === 404 || status === 410) return raw;
  const r = (raw ?? {}) as Record<string, unknown>;
  const some = (v: unknown) => Array.isArray(v) && v.length > 0;
  if (
    !("__error" in r) &&
    (!r.name || r.titleOnly === true) &&
    r.price == null &&
    !some(r.sizes) &&
    !some(r.colorVariants)
  ) {
    throw new Error("The page has no product data.");
  }
  return raw;
}
