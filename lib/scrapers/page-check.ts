/** Tells a product page from a store's refusal. Leaf module: no imports. */

/**
 * Returns the page script's result, or throws when the page can't be the
 * product: a block page (HTTP 403, 429 or a server error) or a page without any
 * product data (a page title or description is none). Both would otherwise be
 * recorded as "sold out", and the next good check would then announce a restock
 * that never happened. A 404 passes, marked `gone`: that is news.
 *
 * `ids`: the product id asked for, and the one in the URL the page ended on
 * (null: not a product URL). Stores redirect a withdrawn product to its category,
 * whose name, prices and size filters look like a product's. A changed id alone
 * is fine, as slugs get renamed, but the page must then carry product data.
 */
export function assertProductPage(
  status: number,
  raw: unknown,
  ids?: { asked: string; landed: string | null },
): unknown {
  if (status === 403 || status === 429 || status >= 500) {
    throw new Error(`The store refused the page (HTTP ${status}).`);
  }
  const r = (raw ?? {}) as Record<string, unknown>;
  if (status === 404 || status === 410) {
    const gone: Record<string, unknown> = { ...r, gone: true };
    // Many scripts fail on a page without a product, which is no surprise here.
    delete gone.__error;
    return gone;
  }
  if (
    ids &&
    (ids.landed === null || (ids.landed !== ids.asked && r.noProduct === true))
  ) {
    throw new Error(
      "The link opens another page of the store, not the product.",
    );
  }
  const some = (v: unknown) => Array.isArray(v) && v.length > 0;
  if (
    !("__error" in r) &&
    (!r.name || r.noProduct === true) &&
    r.price == null &&
    !some(r.sizes) &&
    !some(r.colorVariants)
  ) {
    throw new Error("The page has no product data.");
  }
  return raw;
}
