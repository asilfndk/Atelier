import { z } from "zod";
import type { Brand } from "@/db/schema";

// Far above any real product. The lists and texts come from the store and are kept
// in the database, so an endless one is refused, not cut: a cut size reads as sold out.
const MAX_ITEMS = 500;
const text = z.string().max(500);

/** A single size's stock status */
export const sizeSchema = z.object({
  label: text,
  inStock: z.boolean(),
  /** Per-variant price (e.g. Sephora ml sizes) — absent for most brands */
  price: z.number().nullable().optional(),
});
export type SizeAvailability = z.infer<typeof sizeSchema>;

/** Color-specific variant data — image/sizes/price update from this on color selection */
export const colorVariantSchema = z.object({
  color: text,
  /** Color-specific product URL (?v1=<id>) — tracking + background checks use this URL */
  url: z.string().max(4096).nullable().optional(),
  imageUrl: z.string().nullable().optional(),
  sizes: z.array(sizeSchema).max(MAX_ITEMS).optional(),
  price: z.number().nullable().optional(),
  /** Stock status of a sizeless color variant (e.g. Sephora shades) */
  inStock: z.boolean().nullable().optional(),
});
export type ColorVariant = z.infer<typeof colorVariantSchema>;

/** Normalized product state returned by every scraper */
export const productStockSchema = z.object({
  name: text,
  price: z.number().nullable(),
  currency: z.string().nullable(),
  imageUrl: z.string().nullable(),
  colors: z.array(text).max(MAX_ITEMS),
  sizes: z.array(sizeSchema).max(MAX_ITEMS),
  /** Whether at least one size/color is in stock */
  inStock: z.boolean(),
  /** The store no longer sells it: out of stock in every size, listed or not */
  gone: z.boolean().optional(),
  /** Per-color image/sizes/URL (produced by Zara, Mango and Sephora) */
  colorVariants: z.array(colorVariantSchema).max(MAX_ITEMS).optional(),
});
export type ProductStock = z.infer<typeof productStockSchema>;

/** Product identity extracted from the URL */
export interface ParsedProduct {
  brand: Brand;
  productId: string;
  url: string;
}

/** Also carries which layer the scrape result came from */
export interface ScrapeResult extends ProductStock {
  source: "api" | "browser";
}
