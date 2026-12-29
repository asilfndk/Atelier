import { parseTrPrice } from "./base.ts";

const CURRENCY_SYMBOLS: Record<string, string> = {
  "₺": "TRY",
  TL: "TRY",
  $: "USD",
  "€": "EUR",
  "£": "GBP",
};

/** ISO 4217 code, or null: the value ends up in notifications, so no free text. */
function toCurrency(v: unknown): string | null {
  const s = typeof v === "string" ? v.trim().toUpperCase() : "";
  const code = CURRENCY_SYMBOLS[s] ?? s;
  return /^[A-Z]{3}$/.test(code) ? code : null;
}

/** Longer image URLs (inline `data:` photos) are useless to the renderer. */
const toImageUrl = (v: unknown): string | null =>
  v && String(v).length <= 4096 ? String(v) : null;

/** Normalizes raw scraper data (both layers) into ProductStock */
export function normalizeRaw(raw: unknown): unknown {
  if (raw && typeof raw === "object" && "__error" in raw) {
    throw new Error(
      `In-page extraction error: ${(raw as { __error: string }).__error}`,
    );
  }
  const r = (raw ?? {}) as Record<string, unknown>;
  const toNumber = (v: unknown): number | null =>
    typeof v === "number" || typeof v === "string" ? parseTrPrice(v) : null;
  const normalizeSizes = (v: unknown) =>
    Array.isArray(v)
      ? v.map((s) => {
          const so = (s ?? {}) as Record<string, unknown>;
          const price = toNumber(so.price);
          return {
            label: String(so.label ?? so.size ?? so.name ?? ""),
            inStock: Boolean(
              so.inStock ?? so.available ?? so.isAvailable ?? false,
            ),
            ...(price != null ? { price } : {}),
          };
        })
      : [];
  const sizes = normalizeSizes(r.sizes);
  const colors = Array.isArray(r.colors) ? r.colors.map(String) : [];
  const colorVariants = Array.isArray(r.colorVariants)
    ? r.colorVariants
        .map((v) => {
          const vo = (v ?? {}) as Record<string, unknown>;
          const price = toNumber(vo.price);
          const vSizes = normalizeSizes(vo.sizes);
          return {
            color: String(vo.color ?? ""),
            url: vo.url ? String(vo.url) : null,
            imageUrl: toImageUrl(vo.imageUrl),
            ...(vSizes.length ? { sizes: vSizes } : {}),
            ...(price != null ? { price } : {}),
            ...(typeof vo.inStock === "boolean" ? { inStock: vo.inStock } : {}),
          };
        })
        .filter((v) => v.color)
    : [];
  return {
    name: String(r.name ?? "Untitled item"),
    price: toNumber(r.price),
    currency: toCurrency(r.currency),
    imageUrl: toImageUrl(r.imageUrl),
    colors,
    sizes,
    ...(r.gone === true ? { gone: true } : {}),
    inStock:
      r.gone !== true &&
      (typeof r.inStock === "boolean"
        ? r.inStock
        : sizes.some((s) => s.inStock)),
    ...(colorVariants.length ? { colorVariants } : {}),
  };
}
