// `.ts` keeps this module runnable under node:test (base.ts is a leaf).
import { BROWSER_HEADERS, goneProduct, readText } from "./base.ts";
import type { ColorVariant, ParsedProduct, ProductStock } from "./types";

/** The subset of Shopify's /products/<handle>.js response that we use */
interface ShopifyProduct {
  title?: string;
  price?: number;
  available?: boolean;
  options?: { name?: string; position?: number }[];
  variants?: {
    id?: number;
    option1?: string | null;
    option2?: string | null;
    option3?: string | null;
    available?: boolean;
    price?: number;
    featured_image?: { src?: string } | null;
  }[];
  images?: string[];
}

/**
 * Les Benjamins (Shopify): https://lesbenjamins.com/collections/<cat>/products/<handle>
 *
 * Layer 1 is the real path: Shopify's public `/products/<handle>.js` endpoint
 * (no auth). Prices are in kurus (/100); the response carries no currency
 * field — the TR store sells in TRY. Variant `featured_image` is null across
 * the store today, so `colorVariants[].imageUrl` is omitted and the renderer
 * lazily fetches the variant URL when a color is selected. Layer 2 asks the
 * same endpoint from inside the page.
 */
export async function lesbenjaminsApi(
  parsed: ParsedProduct,
): Promise<ProductStock | null> {
  // Imported here: electron can't be loaded under node:test.
  const { net } = await import("electron");
  // Shopify's Cloudflare answers Electron's Node fetch with HTTP 429 (TLS
  // fingerprint) but serves Chromium's network stack, so go through net.fetch.
  const res = await net.fetch(
    `https://lesbenjamins.com/products/${parsed.productId}.js`,
    { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(8000) },
  );
  // The page of a removed product redirects to the catalog; this endpoint says so.
  if (res.status === 404) return goneProduct(parsed.productId);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return lesbenjaminsProduct(JSON.parse(await readText(res)), parsed.url);
}

/**
 * Reads the `.js` response for the color in the URL. Layer 1 and
 * LESBENJAMINS_PAGE_SCRIPT both run this, so it must stay self-contained:
 * no imports or outer helpers.
 */
export function lesbenjaminsProduct(
  data: ShopifyProduct,
  pageUrl: string,
): ProductStock | null {
  /** Shopify image URLs are protocol-relative ("//cdn.shopify.com/…") */
  const absolutize = (src: string | null | undefined): string | null =>
    src?.startsWith("//") ? `https:${src}` : src || null;

  if (!data || !Array.isArray(data.variants) || !data.variants.length) {
    return null;
  }

  const name = (data.title ?? "").trim();
  if (!name) return null;

  // Option positions vary per Shopify store — resolve by name, not index.
  const options = Array.isArray(data.options) ? data.options : [];
  const optIdx = (re: RegExp) =>
    options.findIndex((o) => re.test(String(o?.name ?? "")));
  const colorIdx = optIdx(/colou?r|renk/i);
  const sizeIdx = optIdx(/size|beden/i);
  const optValue = (
    v: NonNullable<ShopifyProduct["variants"]>[number],
    idx: number,
  ): string | null => {
    if (idx < 0) return null;
    const raw = [v.option1, v.option2, v.option3][idx];
    return typeof raw === "string" && raw.trim() ? raw.trim() : null;
  };

  const toSize = (v: NonNullable<ShopifyProduct["variants"]>[number]) => ({
    label: optValue(v, sizeIdx) ?? "O/S",
    inStock: v.available === true,
    price: typeof v.price === "number" ? v.price / 100 : null,
  });

  const baseUrl = new URL(pageUrl);
  const variantUrl = (id: number | undefined): string | undefined =>
    id != null
      ? `${baseUrl.origin}${baseUrl.pathname}?variant=${id}`
      : undefined;

  // Group variants by color → one ColorVariant per color.
  const colorVariants: ColorVariant[] = [];
  if (colorIdx >= 0) {
    const byColor = new Map<string, NonNullable<ShopifyProduct["variants"]>>();
    for (const v of data.variants) {
      const color = optValue(v, colorIdx);
      if (!color) continue;
      const list = byColor.get(color) ?? [];
      list.push(v);
      byColor.set(color, list);
    }
    for (const [color, list] of byColor) {
      const img = absolutize(
        list.find((v) => v.featured_image?.src)?.featured_image?.src,
      );
      colorVariants.push({
        color,
        url: variantUrl(list[0]?.id),
        ...(img ? { imageUrl: img } : {}),
        sizes: list.map(toSize),
        price: list[0]?.price != null ? list[0].price / 100 : undefined,
      });
    }
  }

  // Active color: match the ?variant= id in the checked URL, else first.
  const variantParam = baseUrl.searchParams.get("variant");
  let active = colorVariants[0];
  if (variantParam && colorIdx >= 0) {
    const av = data.variants.find((v) => String(v.id) === variantParam);
    const ac = av && optValue(av, colorIdx);
    const requested = colorVariants.find((cv) => cv.color === ac);
    // Another color's stock must not be recorded in its place.
    if (!requested) throw new Error("Les Benjamins requested color is missing");
    active = requested;
    // Requested color first, as colors[0] is what the result shows.
    colorVariants.sort((a, b) => Number(b === active) - Number(a === active));
  }
  const sizes = active?.sizes ?? data.variants.map(toSize);

  return {
    name,
    // The requested color's: Shopify's product price is the cheapest variant's.
    price:
      active?.price ??
      (typeof data.price === "number" ? data.price / 100 : null),
    currency: "TRY",
    imageUrl: absolutize(data.images?.[0]),
    colors: colorVariants.map((cv) => cv.color),
    sizes,
    inStock: sizes.length
      ? sizes.some((s) => s.inStock)
      : data.available === true,
    ...(colorVariants.length ? { colorVariants } : {}),
  };
}
