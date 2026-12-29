import { and, desc, eq, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  checkHistory,
  settings,
  trackedProducts,
  type Brand,
  type NewTrackedProduct,
  type Settings,
  type TrackedProduct,
} from "@/db/schema";

/** All tracked products (newest first) */
export function listProducts(): TrackedProduct[] {
  return db
    .select()
    .from(trackedProducts)
    .orderBy(desc(trackedProducts.createdAt))
    .all();
}

export interface TrackInput {
  url: string;
  brand: Brand;
  productId: string;
  name?: string | null;
  imageUrl?: string | null;
  targetSize?: string | null;
  targetColor?: string | null;
  trackStock?: boolean;
  trackPrice?: boolean;
  lastPrice?: number | null;
  currency?: string | null;
  lastInStock?: boolean | null;
  /** Size/color snapshot at track time (for instant display) */
  sizes?: { label: string; inStock: boolean }[] | null;
  colors?: string[] | null;
}

/**
 * Adds a product to tracking. If the same url+size+color combination already
 * exists, returns it (duplicate-record guard — edge case #1).
 */
export function trackProduct(input: TrackInput): TrackedProduct {
  // NULL target columns need IS NULL — `eq(col, "")` never matches a stored
  // NULL, which used to allow duplicate size/color-less tracks.
  const existing = db
    .select()
    .from(trackedProducts)
    .where(
      and(
        eq(trackedProducts.url, input.url),
        input.targetSize
          ? eq(trackedProducts.targetSize, input.targetSize)
          : isNull(trackedProducts.targetSize),
        input.targetColor
          ? eq(trackedProducts.targetColor, input.targetColor)
          : isNull(trackedProducts.targetColor),
      ),
    )
    .get();
  if (existing) return existing;

  const row: NewTrackedProduct = {
    url: input.url,
    brand: input.brand,
    productId: input.productId,
    name: input.name ?? null,
    imageUrl: input.imageUrl ?? null,
    targetSize: input.targetSize ?? null,
    targetColor: input.targetColor ?? null,
    trackStock: input.trackStock ?? true,
    trackPrice: input.trackPrice ?? true,
    lastPrice: input.lastPrice ?? null,
    currency: input.currency ?? null,
    lastInStock: input.lastInStock ?? null,
    // Price-drop baseline: starts from the price at track time.
    lowestPrice: input.lastPrice ?? null,
    lastSizes: input.sizes ? JSON.stringify(input.sizes) : null,
    lastColors: input.colors ? JSON.stringify(input.colors) : null,
    lastCheckedAt: new Date(),
  };
  return db.insert(trackedProducts).values(row).returning().get();
}

/** Partially update product fields (toggle price tracking, lowestPrice maintenance). */
export function updateProduct(
  id: number,
  patch: Partial<
    Pick<TrackedProduct, "trackStock" | "trackPrice" | "lowestPrice">
  >,
): TrackedProduct {
  return db
    .update(trackedProducts)
    .set(patch)
    .where(eq(trackedProducts.id, id))
    .returning()
    .get();
}

export function untrackProduct(id: number): void {
  db.delete(trackedProducts).where(eq(trackedProducts.id, id)).run();
}

/** Price and stock changes kept per product. */
const HISTORY_KEEP = 500;

/** Update the product's latest state; a price or stock change also goes to history */
export function recordCheck(
  id: number,
  {
    inStock,
    price,
    currency,
    sizes,
    colors,
    imageUrl,
    lowestPrice,
  }: {
    inStock: boolean;
    price: number | null;
    currency?: string | null;
    sizes?: { label: string; inStock: boolean }[] | null;
    colors?: string[] | null;
    imageUrl?: string | null;
    /** New price-drop baseline; omit to keep the stored one */
    lowestPrice?: number;
  },
): void {
  // If price is null, leave lastPrice alone: a broken scrape must not wipe
  // the last known good price (and the price-drop comparison).
  const patch: Partial<TrackedProduct> = {
    lastInStock: inStock,
    lastCheckedAt: new Date(),
  };
  if (price != null) patch.lastPrice = price;
  if (currency) patch.currency = currency;
  if (lowestPrice != null) patch.lowestPrice = lowestPrice;
  if (sizes && sizes.length > 0) patch.lastSizes = JSON.stringify(sizes);
  if (colors && colors.length > 0) patch.lastColors = JSON.stringify(colors);
  // If imageUrl is empty/null, leave it alone: a broken scrape must not wipe the existing image.
  if (imageUrl) patch.imageUrl = imageUrl;
  db.transaction((tx) => {
    const last = tx
      .select()
      .from(checkHistory)
      .where(eq(checkHistory.productId, id))
      .orderBy(desc(checkHistory.id))
      .limit(1)
      .get();
    // A null price is a parse miss, not a change.
    const changed =
      !last ||
      last.inStock !== inStock ||
      (price != null && last.price !== price);
    if (changed) {
      tx.insert(checkHistory).values({ productId: id, inStock, price }).run();
    }
    tx.update(trackedProducts)
      .set(patch)
      .where(eq(trackedProducts.id, id))
      .run();
    // Retention: a price that keeps moving would grow the table forever.
    tx.delete(checkHistory)
      .where(
        and(
          eq(checkHistory.productId, id),
          lt(
            checkHistory.id,
            sql`(select min(id) from (select id from check_history where product_id = ${id} order by id desc limit ${HISTORY_KEEP}))`,
          ),
        ),
      )
      .run();
  });
}

/** The product's recorded changes, newest first */
export function priceHistory(id: number) {
  return db
    .select()
    .from(checkHistory)
    .where(eq(checkHistory.productId, id))
    .orderBy(desc(checkHistory.id))
    .limit(HISTORY_KEEP)
    .all();
}

const DEFAULT_SETTINGS: Omit<Settings, "id"> = {
  checkIntervalCron: "*/15 * * * *",
  autolaunch: false,
  notifyStock: true,
  notifyPrice: true,
  autoUpdateCheck: true,
};

/** Get settings; create the default row if missing */
export function getSettings(): Settings {
  const row = db.select().from(settings).where(eq(settings.id, 1)).get();
  if (row) return row;
  return db
    .insert(settings)
    .values({ id: 1, ...DEFAULT_SETTINGS })
    .returning()
    .get();
}

export function updateSettings(patch: Partial<Omit<Settings, "id">>): Settings {
  getSettings(); // guarantee the row exists
  return db
    .update(settings)
    .set(patch)
    .where(eq(settings.id, 1))
    .returning()
    .get();
}
