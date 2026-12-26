import { akinonMovedUrl, akinonProduct, type AkinonKeys } from "./akinon";
import { httpsUrl } from "@/lib/app-url";
import { BROWSER_HEADERS, fetchJson, fetchText, nextData } from "./base";
import { boynerApi } from "./boyner";
import { gratisApi } from "./gratis";
import { ikasProduct } from "./ikas";
import { lesbenjaminsApi } from "./lesbenjamins";
import { levisProduct } from "./levis";
import { nikeApi } from "./nike";
import { pumaProduct } from "./puma";
import {
  inditexParse,
  lastSegmentParse,
  makeScraper,
  type Scraper,
} from "./simple";
import { sneaksupApi } from "./sneaksup";
import { superstepApi } from "./superstep";
import { thenorthfaceApi } from "./thenorthface";
import { tommyApi } from "./tommy";
import { victoriassecretApi } from "./victoriassecret";
import { wunderApi } from "./wunder";
import {
  ADIDAS_PAGE_SCRIPT,
  BERSHKA_PAGE_SCRIPT,
  BOYNER_PAGE_SCRIPT,
  GENERIC_PAGE_SCRIPT,
  TOMMY_PAGE_SCRIPT,
  GRATIS_PAGE_SCRIPT,
  IKAS_PAGE_SCRIPT,
  LEFTIES_PAGE_SCRIPT,
  LEVIS_PAGE_SCRIPT,
  makeAkinonScript,
  MANGO_PAGE_SCRIPT,
  MASSIMODUTTI_PAGE_SCRIPT,
  NIKE_PAGE_SCRIPT,
  OYSHO_PAGE_SCRIPT,
  PULLANDBEAR_PAGE_SCRIPT,
  PUMA_PAGE_SCRIPT,
  SEPHORA_PAGE_SCRIPT,
  SNEAKSUP_PAGE_SCRIPT,
  SPORTINN_PAGE_SCRIPT,
  STRADIVARIUS_PAGE_SCRIPT,
  THENORTHFACE_PAGE_SCRIPT,
  VICTORIASSECRET_PAGE_SCRIPT,
  WUNDER_PAGE_SCRIPT,
  ZARA_PAGE_SCRIPT,
} from "./page-script";
import type { ParsedProduct, ScrapeResult } from "./types";

// Only the p-code is a product for Zara/Bershka (l-codes are listings);
// the newer platforms use l/p interchangeably.
const P_CODE = /p(\d+)(?:\.html)?$/i;
const LP_CODE = /[lp](\d+)(?:\.html)?$/i;

// Each Akinon store names its variant attributes differently.
const BARCIN: AkinonKeys = {
  color: "integration_color_hash",
  size: "integration_size",
};
const INTERSPORT: AkinonKeys = {
  color: "integration_renk",
  size: "integration_beden",
  colorName: "integration_renk_tonu",
  // The option label is the US shoe size ("9,5"); the pages show the TR one ("43").
  sizeName: "filterable_size",
};
const SPX: AkinonKeys = {
  color: "integration_color_code",
  size: "integration_first_size",
  colorName: "filterable_color",
  sizeName: "filterable_size",
};

/** /urun/<slug>/<code>/ → product code (e.g. ki6678); otherwise the last segment. */
function urunCodeParse(u: URL): { productId: string } | null {
  const parts = u.pathname.split("/").filter(Boolean);
  const idx = parts.indexOf("urun");
  const productId =
    (idx >= 0 && parts.length > idx + 2
      ? parts[idx + 2]
      : parts[parts.length - 1]) ?? "";
  return productId ? { productId } : null;
}

/** The code `pattern` captures at the tail of the last segment; otherwise the segment itself. */
const slugCodeParse = (pattern: RegExp) => (u: URL) => {
  const last = u.pathname.split("/").filter(Boolean).pop() ?? "";
  const productId = last.match(pattern)?.[1] ?? last;
  return productId ? { productId } : null;
};

const IKAS = {
  script: IKAS_PAGE_SCRIPT,
  ready: "!!document.getElementById('__NEXT_DATA__')",
  parse: lastSegmentParse,
  api: async (p: ParsedProduct) =>
    ikasProduct(
      nextData(await fetchText(p.url, 8000, { Accept: "text/html" })),
      p.url,
    ),
};

/** Akinon's JSON page (`?format=json`); the server is slow (2–7s), hence the timeout. */
async function akinonApi(p: ParsedProduct, keys: AkinonKeys) {
  const load = (url: string) => {
    const endpoint = new URL(url);
    endpoint.searchParams.set("format", "json");
    return fetchJson(endpoint.href, 15000);
  };
  const json = await load(p.url);
  const moved = await akinonMovedUrl(json, p.url, (url) =>
    fetch(url, {
      headers: BROWSER_HEADERS,
      signal: AbortSignal.timeout(15000),
    }),
  );
  return moved
    ? akinonProduct(await load(moved), moved, keys)
    : akinonProduct(json, p.url, keys);
}

const scrapers: Scraper[] = [
  makeScraper({
    brand: "zara",
    hostname: "zara.com",
    script: ZARA_PAGE_SCRIPT,
    // locale: /tr/tr/... → "tr/tr"
    parse: (u) => inditexParse(u, P_CODE, 2),
  }),
  makeScraper({
    brand: "bershka",
    hostname: "bershka.com",
    script: BERSHKA_PAGE_SCRIPT,
    parse: (u) => inditexParse(u, P_CODE),
  }),
  makeScraper({
    brand: "stradivarius",
    hostname: "stradivarius.com",
    script: STRADIVARIUS_PAGE_SCRIPT,
    parse: (u) => inditexParse(u, LP_CODE),
  }),
  makeScraper({
    brand: "pullandbear",
    hostname: "pullandbear.com",
    script: PULLANDBEAR_PAGE_SCRIPT,
    parse: (u) => inditexParse(u, LP_CODE),
  }),
  makeScraper({
    brand: "lefties",
    hostname: "lefties.com",
    script: LEFTIES_PAGE_SCRIPT,
    parse: (u) => inditexParse(u, LP_CODE),
  }),
  makeScraper({
    brand: "oysho",
    hostname: "oysho.com",
    script: OYSHO_PAGE_SCRIPT,
    parse: (u) => inditexParse(u, LP_CODE),
  }),
  makeScraper({
    brand: "massimodutti",
    hostname: "massimodutti.com",
    script: MASSIMODUTTI_PAGE_SCRIPT,
    parse: (u) => inditexParse(u, LP_CODE),
  }),
  makeScraper({
    brand: "sneaksup",
    hostname: "sneaksup.com",
    script: SNEAKSUP_PAGE_SCRIPT,
    parse: lastSegmentParse,
    api: sneaksupApi,
  }),
  makeScraper({
    brand: "sportinn",
    hostname: "sportinn.com.tr",
    script: SPORTINN_PAGE_SCRIPT,
    parse: lastSegmentParse,
  }),
  makeScraper({
    brand: "tommy",
    hostname: "tommy.com",
    script: TOMMY_PAGE_SCRIPT,
    // ...erkek-hirka_206739 → 206739; otherwise the slug itself.
    parse: slugCodeParse(/_(\d+)$/),
    api: tommyApi,
  }),
  makeScraper({
    brand: "levis",
    hostname: "levis.com.tr",
    script: LEVIS_PAGE_SCRIPT,
    // No JSON-LD; the script refetches the page itself.
    ready: "!!document.querySelector('[data-js=p-alternate]')",
    // ...-grey-nights_129581 → 129581; otherwise the slug itself.
    parse: slugCodeParse(/_(\d+)$/),
    api: (p) => levisProduct(p.url, fetchText),
  }),
  makeScraper({
    brand: "victoriassecret",
    hostname: "victoriassecret.com.tr",
    script: VICTORIASSECRET_PAGE_SCRIPT,
    // ...-VS27291321 → VS27291321; otherwise the slug.
    parse: slugCodeParse(/-(VS\d+)$/i),
    api: victoriassecretApi,
  }),
  makeScraper({
    brand: "boyner",
    hostname: "boyner.com.tr",
    script: BOYNER_PAGE_SCRIPT,
    api: boynerApi,
    // ...-p-15917358 → 15917358
    parse: (u) => {
      const m = u.pathname.match(/-p-(\d+)/i);
      const last = u.pathname.split("/").filter(Boolean).pop() ?? "";
      const productId = m ? m[1] : last;
      return productId ? { productId } : null;
    },
  }),
  makeScraper({
    brand: "wunder",
    hostname: "wunder.com.tr",
    script: WUNDER_PAGE_SCRIPT,
    parse: lastSegmentParse,
    api: wunderApi,
  }),
  makeScraper({
    brand: "superstep",
    hostname: "superstep.com.tr",
    script: GENERIC_PAGE_SCRIPT,
    parse: urunCodeParse,
    api: superstepApi,
  }),
  makeScraper({
    brand: "mango",
    hostname: "shop.mango.com",
    script: MANGO_PAGE_SCRIPT,
    // No JSON-LD; Next.js flight data (absent on the Vercel checkpoint page).
    ready: "Array.isArray(self.__next_f)",
    // /tr/tr/p/.../27045166/99/00 → first 6+ digit segment is the product code
    parse: (u) => {
      const parts = u.pathname.split("/").filter(Boolean);
      const productId =
        parts.find((s) => /^\d{6,}$/.test(s)) ?? parts.pop() ?? "";
      return productId ? { productId } : null;
    },
  }),
  makeScraper({
    brand: "sephora",
    hostname: "sephora.com.tr",
    script: SEPHORA_PAGE_SCRIPT,
    // The 5+ digit number at the slug tail is the product code (e.g. ...-733611)
    parse: (u) => {
      const last = u.pathname.split("/").filter(Boolean).pop() ?? "";
      if (!last.endsWith(".html")) return null;
      const slug = last.replace(/\.html$/, "");
      const m = slug.match(/-(\d{5,})$/);
      return { productId: m ? m[1] : slug };
    },
  }),
  makeScraper({
    brand: "gratis",
    hostname: "gratis.com",
    script: GRATIS_PAGE_SCRIPT,
    // .../<slug>-p-10209728 → product code is in the last "-p-" segment
    parse: (u) => {
      const m = u.pathname.match(/-p-(\d+)\/?$/);
      return m ? { productId: m[1] } : null;
    },
    api: gratisApi,
  }),
  makeScraper({
    brand: "lesbenjamins",
    hostname: "lesbenjamins.com",
    script: GENERIC_PAGE_SCRIPT,
    // /products/<handle> anywhere in the path (also under /collections/<cat>/)
    parse: (u) => {
      const m = u.pathname.match(/\/products\/([\w-]+)/);
      return m ? { productId: m[1] } : null;
    },
    api: lesbenjaminsApi,
  }),
  makeScraper({
    brand: "nike",
    hostname: "nike.com",
    script: NIKE_PAGE_SCRIPT,
    // /tr/t/<slug>/<styleColor>, or the canonical /tr/t/<slug> (default colorway)
    parse: (u) => {
      const m = u.pathname.match(
        /^\/tr\/t\/([^/]+?)(?:\/([A-Z0-9]+-\d{3}))?\/?$/i,
      );
      return m ? { productId: m[2] ?? m[1] } : null;
    },
    api: nikeApi,
  }),
  makeScraper({
    brand: "barcin",
    hostname: "barcin.com",
    // Color-aware Layer 2: a color-blind scrape would record the default color's stock.
    script: makeAkinonScript(BARCIN),
    parse: lastSegmentParse,
    api: (p) => akinonApi(p, BARCIN),
  }),
  makeScraper({
    brand: "intersport",
    hostname: "intersport.com.tr",
    script: makeAkinonScript(INTERSPORT),
    parse: urunCodeParse,
    api: (p) => akinonApi(p, INTERSPORT),
  }),
  makeScraper({
    brand: "fashfed",
    hostname: "fashfed.com",
    // Same Akinon attributes as Intersport; URLs keep their ?seller_id.
    script: makeAkinonScript(INTERSPORT),
    parse: urunCodeParse,
    api: (p) => akinonApi(p, INTERSPORT),
  }),
  makeScraper({
    brand: "spx",
    hostname: "spx.com.tr",
    script: makeAkinonScript(SPX),
    parse: lastSegmentParse,
    api: (p) => akinonApi(p, SPX),
  }),
  makeScraper({
    brand: "thenorthface",
    hostname: "thenorthface.com.tr",
    script: THENORTHFACE_PAGE_SCRIPT,
    ready: "!!window.insider_object?.product",
    parse: lastSegmentParse,
    api: thenorthfaceApi,
  }),
  makeScraper({
    brand: "columbia",
    hostname: "columbia.com.tr",
    // Same storefront as SneaksUp, without its JSON-LD.
    script: SNEAKSUP_PAGE_SCRIPT,
    ready: "!!document.getElementById('__NEXT_DATA__')",
    parse: lastSegmentParse,
    api: sneaksupApi,
  }),
  makeScraper({ brand: "konfuse", hostname: "konfuse.shop", ...IKAS }),
  makeScraper({ brand: "bushido", hostname: "bushido-shop.com", ...IKAS }),
  makeScraper({
    brand: "watsons",
    hostname: "watsons.com.tr",
    script: GENERIC_PAGE_SCRIPT,
    // .../<slug>/p/BP_1376242 → the segment after /p/ is the product code
    parse: (u) => {
      const m = u.pathname.match(/\/p\/([\w-]+)\/?$/);
      return m ? { productId: m[1] } : null;
    },
  }),
  makeScraper({
    brand: "adidas",
    hostname: "adidas.com.tr",
    script: ADIDAS_PAGE_SCRIPT,
    // The Akamai check page has no Next.js state.
    ready: "!!document.getElementById('__NEXT_DATA__')",
    // /tr/<slug>/KE8167.html → KE8167 (the article code)
    parse: (u) => {
      const m = u.pathname.match(/\/([A-Z0-9]{5,})\.html$/i);
      return m ? { productId: m[1].toUpperCase() } : null;
    },
    // No Layer 1: Akamai answers a Node request to /api/products with HTTP 403.
  }),
  makeScraper({
    brand: "puma",
    hostname: "tr.puma.com",
    script: PUMA_PAGE_SCRIPT,
    // <slug>-090697-01.html → 090697_01 (model and color, as the store writes it)
    parse: (u) => {
      const m = u.pathname.match(/-(\d{6})-(\d{2})\.html$/);
      if (m) return { productId: `${m[1]}_${m[2]}` };
      const last = u.pathname.split("/").filter(Boolean).pop() ?? "";
      return last.endsWith(".html") ? { productId: last.slice(0, -5) } : null;
    },
    api: async (p) =>
      pumaProduct(await fetchText(p.url, 8000, { Accept: "text/html" }), p.url),
  }),
];

/** Return the scraper that can handle the http(s) URL (null if none) */
export function getScraperForUrl(url: string): Scraper | null {
  const secure = httpsUrl(url);
  const host = secure && new URL(secure).hostname;
  return (host && scrapers.find((s) => s.handlesHost(host))) || null;
}

// ponytail: in-flight only, no TTL cache; add one if a click right after a round should reuse the result
const inflight = new Map<string, Promise<ScrapeResult>>();

/**
 * Check a URL, always over https. Throws a meaningful error when unsupported.
 * Concurrent calls for the same URL share one scrape.
 */
export async function checkUrl(
  url: string,
  interactive = false,
): Promise<ScrapeResult> {
  const secure = httpsUrl(url);
  const scraper = getScraperForUrl(url);
  if (!secure || !scraper) {
    throw new Error(
      "This link isn't supported. Paste a product link from one of the supported stores.",
    );
  }
  let p = inflight.get(secure);
  // ponytail: a caller that joins an in-flight background check keeps that check's queue position
  if (!p) {
    p = scraper
      .check(secure, interactive)
      .finally(() => inflight.delete(secure));
    inflight.set(secure, p);
  }
  return p;
}

export type { ScrapeResult } from "./types";
export type { Scraper };
