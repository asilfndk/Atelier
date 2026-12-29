// `.ts` keeps this module runnable under node:test (base.ts is a leaf).
import { fetchText } from "./base.ts";
import type { ColorVariant, ParsedProduct, ProductStock } from "./types";

/** The Insider analytics object every product page sets inline */
interface InsiderProduct {
  id?: string;
  name?: string;
  currency?: string;
  unit_sale_price?: number;
  stock?: number;
  color?: string;
  product_image_url?: string;
}

interface SizeAttribute {
  Name?: string;
  Values?: { Name?: string; StockAvailability?: string | null }[];
}

interface SiblingColor {
  Url?: string;
  Sku?: string;
  Mpn?: string;
  StockAvailability?: boolean;
  ProductPrice?: { PriceValue?: number };
  SpecificationAttributeModels?: {
    SpecificationAttributeName?: string;
    ValueRaw?: string;
  }[];
}

/**
 * The North Face (GrandNode): https://www.thenorthface.com.tr/<slug>-<sku>
 *
 * Reads the JSON inlined in the server-rendered page: the Insider
 * object (name, price, photo), the "Beden" attribute (each size's stock) and
 * `MergeProductByMpn` (the product's other colors, each its own page, without
 * the current one). Many products have no color name: the SKU minus the model
 * code stands in, as it also does when colorways share a name. Layer 2
 * runs this same function in the page (THENORTHFACE_PAGE_SCRIPT), so it must
 * stay self-contained: no references outside its own body.
 */
export function thenorthfaceProduct(
  html: string,
  pageUrl: string,
): ProductStock | null {
  /** The JSON assigned inline to `name`; each assignment ends its line */
  const inlineJson = (name: string): unknown => {
    const marker = `${name} = `;
    // Line by line, not one regex: that one hangs on crafted HTML.
    for (let at = html.indexOf(marker); at >= 0;) {
      const eol = html.indexOf("\n", at);
      const line = html
        .slice(at + marker.length, eol < 0 ? undefined : eol)
        .trimEnd();
      if (/^[[{]/.test(line) && /[\]}];$/.test(line.slice(-2))) {
        return JSON.parse(line.slice(0, -1));
      }
      at = eol < 0 ? -1 : html.indexOf(marker, eol);
    }
    return null;
  };

  const p = inlineJson(
    "window.insider_object.product",
  ) as InsiderProduct | null;
  if (!p?.name) return null;

  const attributes = (inlineJson("this.ProductAttributes") ??
    []) as SizeAttribute[];
  const sizes = (attributes.find((a) => a.Name === "Beden")?.Values ?? []).map(
    (v) => ({
      label: String(v.Name ?? "").trim(),
      inStock: v.StockAvailability === "Stokta var",
    }),
  );
  const price = p.unit_sale_price ?? null;
  const imageUrl = p.product_image_url ?? null;

  const siblings = (inlineJson("compare.mainProduct.MergeProductByMpn") ??
    []) as SiblingColor[];
  const code = (sku?: string) =>
    String(sku ?? "").slice(String(siblings[0]?.Mpn ?? "").length);
  const siblingName = (s: SiblingColor) =>
    (
      s.SpecificationAttributeModels?.find(
        (a) => a.SpecificationAttributeName === "Renk",
      )?.ValueRaw ?? ""
    ).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
  const nameCounts = new Map<string, number>();
  for (const n of [p.color ?? "", ...siblings.map(siblingName)]) {
    nameCounts.set(n, (nameCounts.get(n) ?? 0) + 1);
  }
  const label = (name: string, sku?: string) =>
    !name || (nameCounts.get(name) ?? 0) > 1
      ? [name, code(sku)].filter(Boolean).join(" ")
      : name;
  const inStock = sizes.length
    ? sizes.some((s) => s.inStock)
    : Number(p.stock) > 0;

  const colorVariants: ColorVariant[] = siblings.length
    ? [
        {
          color: label(p.color ?? "", p.id),
          url: pageUrl,
          price,
          inStock,
          imageUrl,
          sizes,
        },
        ...siblings.map((s) => ({
          color: label(siblingName(s), s.Sku),
          url: s.Url,
          price: s.ProductPrice?.PriceValue ?? null,
          inStock: s.StockAvailability === true,
        })),
      ]
    : [];

  return {
    name: p.name,
    price,
    currency: p.currency ?? "TRY",
    imageUrl,
    colors: colorVariants.map((v) => v.color),
    sizes,
    inStock,
    ...(colorVariants.length ? { colorVariants } : {}),
  };
}

export const thenorthfaceApi = async (p: ParsedProduct) =>
  thenorthfaceProduct(
    await fetchText(p.url, 8000, { Accept: "text/html" }),
    p.url,
  );
