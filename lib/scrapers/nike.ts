// `.ts` keeps this module runnable under node:test (base.ts is a leaf).
import { fetchJson, fetchText, nextData } from "./base.ts";
import type { ColorVariant, ParsedProduct, ProductStock } from "./types";

/** The subset of a `__NEXT_DATA__` product that we use */
interface NikeProduct {
  styleColor?: string;
  colorDescription?: string;
  statusModifier?: string;
  pdpUrl?: { url?: string };
  prices?: { currentPrice?: number; currency?: string };
  productInfo?: { fullTitle?: string };
  contentImages?: { properties?: { squarish?: { url?: string } } }[];
  sizes?: {
    label?: string;
    localizedLabel?: string;
    gtins?: { gtin?: string }[];
  }[];
}

/** The subset of a `product_feed/threads/v3` object that we use */
interface NikeFeedThread {
  productInfo?: {
    merchProduct?: { styleColor?: string; status?: string };
    merchPrice?: { currentPrice?: number; currency?: string };
    productContent?: { fullTitle?: string };
    skus?: { nikeSize?: string }[];
  }[];
}

/** "M Tall" → "M · Tall" (third dimension in the label) */
const sizeLabel = (s: string) => s.replace(/(?<!\s)\s+(Tall|Short)$/i, " · $1");

/** The color a link names: /tr/t/<slug>/<styleColor>; the canonical link has none */
const styleOf = (url: string) =>
  new URL(url).pathname.match(/\/([A-Z0-9]+-\d{3})\/?$/i)?.[1].toUpperCase();

/**
 * A color Nike takes off sale loses its page: HTTP 404, or a redirect to the
 * product's canonical link, which shows another color. The product feed then
 * lists it as `INACTIVE` or not at all (warehouse GTINs may still show stock,
 * but it cannot be bought). Report that as out of stock so the row keeps being
 * checked; the page returns if Nike sells it again. `null` when the feed gives
 * no answer or lists the color as active.
 */
export function offSaleStock(
  threads: NikeFeedThread[] | undefined,
  url: string,
): ProductStock | null {
  if (!threads) return null;
  const styleColor = styleOf(url);
  const infos = threads
    .flatMap((t) => t.productInfo ?? [])
    .filter((i) => i.merchProduct?.styleColor === styleColor);
  if (infos.some((i) => i.merchProduct?.status === "ACTIVE")) return null;
  const info = infos.at(0);
  // Without a feed entry only the link names it: "<slug words>-<8 character id>".
  const slug = new URL(url).pathname.split("/t/")[1]?.split("/")[0] ?? "";
  const words = slug.replace(/-[a-z0-9]{8}$/i, "").replaceAll("-", " ");
  return {
    name:
      info?.productContent?.fullTitle ??
      words.replace(/(^| )[a-z]/g, (c) => c.toUpperCase()),
    price: info?.merchPrice?.currentPrice ?? null,
    currency: info?.merchPrice?.currency ?? "TRY",
    imageUrl: null,
    colors: [],
    sizes: (info?.skus ?? []).flatMap((k) =>
      k.nikeSize ? [{ label: sizeLabel(k.nikeSize), inStock: false }] : [],
    ),
    inStock: false,
    gone: true,
  };
}

/** What the product feed says about a color whose page is not served */
async function offSale(url: string, styleColor: string) {
  const feed = (await fetchJson(
    `https://api.nike.com/product_feed/threads/v3/?filter=marketplace(TR)&filter=language(tr)&filter=channelId(d9a5bc42-4b9c-4976-858a-f159cf99c647)&filter=productInfo.merchProduct.styleColor(${styleColor})`,
  )) as { objects?: NikeFeedThread[] };
  return offSaleStock(feed.objects, url);
}

interface NikePageProps {
  selectedProduct?: NikeProduct;
  productGroups?: { products?: Record<string, NikeProduct> }[];
  locale?: { merchGroup?: string };
}

/**
 * Nike: https://www.nike.com/tr/t/<slug>/<styleColor>
 *
 * Layer 1 reads the server-rendered `__NEXT_DATA__` (every colorway's sizes,
 * GTINs, price and photo) and the public `available_gtins` API (one request
 * per colorway, in parallel; a GTIN missing from the response is out of
 * stock). `ACTIVE` in the page state only means a listed SKU. A color whose
 * page is not served is checked against the product feed (`offSaleStock`). Layer 2 falls back to
 * the hydrated size inputs.
 */
export async function nikeApi(
  parsed: ParsedProduct,
): Promise<ProductStock | null> {
  const asked = styleOf(parsed.url);
  let html: string;
  try {
    html = await fetchText(parsed.url, 8000, { Accept: "text/html" });
  } catch (e) {
    if (!asked || !(e instanceof Error) || e.message !== "HTTP 404") throw e;
    return offSale(parsed.url, asked);
  }
  const state = nextData(html)?.props?.pageProps as NikePageProps | undefined;
  const shown = state?.selectedProduct;
  if (!state || !shown?.styleColor) return null;

  const products = (state.productGroups ?? []).flatMap((g) =>
    Object.values(g.products ?? {}),
  );
  if (!products.some((p) => p.styleColor === shown.styleColor)) {
    products.unshift(shown);
  }
  const selected = asked ? products.find((p) => p.styleColor === asked) : shown;
  // Never the shown color's stock for another one.
  if (!selected) return offSale(parsed.url, asked!);
  const name = (selected.productInfo ?? shown.productInfo)?.fullTitle;
  if (!name) return null;
  const merchGroup = state.locale?.merchGroup ?? "XP";

  const colorVariants: ColorVariant[] = await Promise.all(
    products.map(async (p) => {
      const data = (await fetchJson(
        `https://api.nike.com/deliver/available_gtins/v3?filter=styleColor(${p.styleColor})&filter=merchGroup(${merchGroup})`,
      ).catch((e) => {
        if (p.styleColor === selected.styleColor) throw e;
        return null;
      })) as { objects?: { gtin?: string; available?: boolean }[] } | null;
      const color = p.colorDescription || p.styleColor || "";
      const price = p.prices?.currentPrice ?? null;
      // A failed sibling keeps only its URL; the renderer lazily checks it.
      if (!data) return { color, url: p.pdpUrl?.url, price };
      const available = new Set(
        (data.objects ?? []).filter((o) => o.available).map((o) => o.gtin),
      );
      const soldOut = /SOLD_OUT|OUT_OF_STOCK|UNAVAILABLE/.test(
        p.statusModifier ?? "",
      );
      const sizes = (p.sizes ?? []).map((s) => ({
        label: sizeLabel(s.localizedLabel || s.label || ""),
        inStock: !soldOut && (s.gtins ?? []).some((g) => available.has(g.gtin)),
      }));
      const img = p.contentImages?.find((i) => i.properties?.squarish?.url)
        ?.properties?.squarish?.url;
      return {
        color,
        url: p.pdpUrl?.url,
        ...(img ? { imageUrl: img } : {}),
        sizes,
        price,
        inStock: sizes.some((s) => s.inStock),
      };
    }),
  );

  const active =
    colorVariants[
      products.findIndex((p) => p.styleColor === selected.styleColor)
    ];
  return {
    name,
    price: active.price ?? null,
    currency: selected.prices?.currency ?? "TRY",
    imageUrl: active.imageUrl ?? null,
    colors: colorVariants.map((v) => v.color),
    sizes: active.sizes ?? [],
    inStock: active.inStock === true,
    colorVariants,
  };
}
