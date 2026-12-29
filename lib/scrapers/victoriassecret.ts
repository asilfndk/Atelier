// `.ts` keeps this module runnable under node:test (base.ts is a leaf).
import {
  BROWSER_HEADERS,
  fetchText,
  meta,
  parseTrPrice,
  readText,
} from "./base.ts";
import type { ParsedProduct, ProductStock } from "./types";

/** The subset of Ticimax's `productDetailModel` that we use */
interface VsModel {
  productId?: number;
  productName?: string;
  products?: { satisFiyatiStr?: string; indirimliFiyatiStr?: string }[];
  productVariantData?: {
    tanim?: string;
    ekSecenekTipiTanim?: string;
    stokAdedi?: number;
  }[];
  productImages?: { bigImagePath?: string }[];
}

// Same leading size token as VICTORIASSECRET_PAGE_SCRIPT.
const TOKEN = /^(XXS|XS|S|M|L|XL|XXL|XXXL|[2-6]XL|\d{1,3}([.,]\d)?)/i;

/**
 * The price the product page ends up showing. Campaign prices ("%40 İndirim")
 * are in neither the page's HTML nor its JSON-LD: the page asks for them after
 * load, and shows the last badge's price when `showDiscountedPrice` is set
 * (multi-buy offers leave it unset). No usable answer returns null, not the
 * list price: the last known price then stays, instead of a false rise followed
 * by a false price-drop alert.
 *
 * Serialized into VICTORIASSECRET_PAGE_SCRIPT, so it must stay self-contained.
 */
export async function campaignPrice(
  productId: unknown,
  listPrice: number | null,
  post: (path: string, body: unknown) => Promise<unknown>,
): Promise<number | null> {
  const id = Number(productId);
  if (!id) return null;
  try {
    const answer = (await post("/api/product/GetCampaignBadge", {
      ProductList: [{ ProductCardId: id, ProductVariandIdList: [] }],
    })) as {
      badgeList?: {
        productCardId?: number;
        optionBadges?: {
          showDiscountedPrice?: boolean;
          nonDiscountPriceToBeDisplayed?: number | null;
          discountedPriceToBeDisplayed?: number | null;
        }[];
      }[];
    }[];
    if (!Array.isArray(answer)) return null;
    const badge = answer
      .flatMap((a) => a.badgeList ?? [])
      .find((b) => Number(b.productCardId) === id)
      ?.optionBadges?.at(-1);
    const full = Number(badge?.nonDiscountPriceToBeDisplayed);
    if (!badge?.showDiscountedPrice || !(full > 0)) return listPrice;
    const discounted = Number(badge.discountedPriceToBeDisplayed);
    return discounted > 0 ? discounted : full;
  } catch {
    return null;
  }
}

/**
 * Victoria's Secret (Ticimax): https://www.victoriassecret.com.tr/<slug>-VS27291321
 *
 * Layer 1 reads the `var productDetailModel = {...};` the product page embeds
 * (the `.size_box` markup only exists after the page JS runs). Sizes come from
 * `productVariantData` with the page script's label rule; a label is in stock
 * when any of its rows has stock. Prices are the VAT-inclusive `*Str` values
 * (`satisFiyati` is pre-VAT); a "0,00 TL" discount price falls back to the
 * sale price, and a campaign overrides both. Sizeless items return null and stay on Layer 2.
 */
export async function victoriassecretApi(
  parsed: ParsedProduct,
): Promise<ProductStock | null> {
  const html = await fetchText(parsed.url, 8000, { Accept: "text/html" });
  // Two searches, not one regex across the page: that one hangs on crafted HTML.
  const start = html.search(/var productDetailModel\s*=\s*\{/);
  if (start < 0) return null;
  const model = html.slice(html.indexOf("{", start));
  const end = model.search(/\};\s*globalModel/);
  if (end < 0) return null;
  const d = JSON.parse(model.slice(0, end + 1)) as VsModel;
  const row = d.products?.[0];
  if (!d.productName || !row) return null;

  // Bras split into "Bant" + "Kap" rows per SKU; ORing a band across cups (or a
  // size across colors) would report stock nobody can buy. Those stay on Layer 2.
  const rows = d.productVariantData ?? [];
  if (rows.some((v) => v.ekSecenekTipiTanim !== "Beden")) return null;
  const stock = new Map<string, boolean>();
  for (const v of rows) {
    const label = (v.tanim ?? "").trim().match(TOKEN)?.[1].toUpperCase();
    if (label) stock.set(label, stock.get(label) || Number(v.stokAdedi) > 0);
  }
  if (!stock.size) return null;
  const sizes = [...stock].map(([label, inStock]) => ({ label, inStock }));

  return {
    name: d.productName,
    price: await campaignPrice(
      d.productId,
      parseTrPrice(row.indirimliFiyatiStr) || parseTrPrice(row.satisFiyatiStr),
      async (path, body) => {
        const res = await fetch(new URL(path, parsed.url).href, {
          method: "POST",
          headers: { ...BROWSER_HEADERS, "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return JSON.parse(await readText(res)) as unknown;
      },
    ),
    currency: "TRY",
    imageUrl: d.productImages?.[0]?.bigImagePath || meta(html, "og:image"),
    colors: [],
    sizes,
    inStock: sizes.some((s) => s.inStock),
  };
}
