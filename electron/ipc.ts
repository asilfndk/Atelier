import { app, ipcMain, shell } from "electron";
import { z } from "zod";
import { checkUrl, getScraperForUrl } from "@/lib/scrapers";
import {
  getSettings,
  listProducts,
  priceHistory,
  trackProduct,
  untrackProduct,
  updateProduct,
  updateSettings,
  type TrackInput,
} from "@/lib/repo";
import type { TrackedProduct } from "@/db/schema";
import { httpsUrl, isAppUrl } from "@/lib/app-url";
import { appBaseUrl, emitProductsChanged } from "./app-state";
import { setAutoLaunch } from "./autolaunch";
import { notifyTest } from "./notifications";
import { checkAll, reschedule } from "./scheduler";
import {
  checkForUpdate,
  downloadUpdate,
  getUpdateState,
  startAutoUpdateChecks,
  stopAutoUpdateChecks,
} from "./updater";

// Runtime validation of renderer payloads (defense-in-depth: the renderer is
// local, but an untyped patch reaching Drizzle's .set() must never carry
// arbitrary columns).
const productPatchSchema = z
  .object({
    trackStock: z.boolean().optional(),
    trackPrice: z.boolean().optional(),
  })
  .strict();

const settingsPatchSchema = z
  .object({
    checkIntervalCron: z.string().max(100).optional(),
    autolaunch: z.boolean().optional(),
    notifyStock: z.boolean().optional(),
    notifyPrice: z.boolean().optional(),
    autoUpdateCheck: z.boolean().optional(),
  })
  .strict();

type Handler = Parameters<typeof ipcMain.handle>[1];

/** ipcMain.handle that answers only the app's own page, never a foreign frame. */
function handle(channel: string, fn: Handler): void {
  ipcMain.handle(channel, (e, ...args) => {
    let url = "";
    try {
      url = e.senderFrame?.url ?? "";
    } catch {
      // Frame already gone: treat as untrusted.
    }
    if (!isAppUrl(url, appBaseUrl())) throw new Error("Untrusted IPC sender.");
    return fn(e, ...args);
  });
}

/**
 * Renderer ↔ Main bridge. All channels are whitelisted and exposed through
 * preload as `window.api.*`.
 */
export function registerIpc(): void {
  handle("check-url", async (_e, url: string) => checkUrl(url, true));

  handle("track", async (_e, input: TrackInput & { url: string }) => {
    const url = httpsUrl(input.url);
    const scraper = url && getScraperForUrl(url);
    if (!scraper) throw new Error("This link isn't supported.");
    const parsed = scraper.parseUrl(url);
    if (!parsed) throw new Error("This product link couldn't be read.");
    const product = trackProduct({
      ...input,
      url,
      brand: parsed.brand,
      productId: parsed.productId,
    });
    emitProductsChanged();
    return product;
  });

  handle("untrack", async (_e, id: number) => {
    untrackProduct(id);
    emitProductsChanged();
    return { ok: true };
  });

  handle("list-products", async () => listProducts());

  // Per-product tracking settings (e.g. toggle price tracking later).
  handle(
    "update-product",
    async (
      _e,
      id: number,
      patch: Partial<Pick<TrackedProduct, "trackStock" | "trackPrice">>,
    ) => {
      const product = updateProduct(id, productPatchSchema.parse(patch));
      emitProductsChanged();
      return product;
    },
  );

  handle("price-history", async (_e, id: number) => priceHistory(id));

  handle("get-settings", async () => getSettings());

  handle("set-settings", async (_e, patch) => {
    const next = updateSettings(settingsPatchSchema.parse(patch));
    if ("checkIntervalCron" in patch) reschedule();
    if ("autolaunch" in patch) setAutoLaunch(next.autolaunch);
    if ("autoUpdateCheck" in patch) {
      if (next.autoUpdateCheck) {
        startAutoUpdateChecks();
        void checkForUpdate(); // check immediately when turned on
      } else {
        stopAutoUpdateChecks();
      }
    }
    return next;
  });

  // Manual "check now"
  handle("check-now", async () => {
    await checkAll();
    return { ok: true };
  });

  handle("open-external", async (_e, url: string) => {
    // Only "View on site" uses this: never hand another site, file: or a custom
    // scheme to the OS.
    const secure = httpsUrl(String(url));
    if (!secure || !getScraperForUrl(secure)) {
      throw new Error("Only links to a supported store can be opened.");
    }
    await shell.openExternal(new URL(secure).href);
    return { ok: true };
  });

  // Test notification: triggers macOS registration + shows the user it works.
  handle("test-notification", async () => {
    notifyTest();
    return { ok: true };
  });

  // Update check (GitHub Releases).
  handle("get-app-version", async () => app.getVersion());
  handle("update-check", async () => checkForUpdate());
  handle("update-download", async () => downloadUpdate());
  handle("update-state", async () => getUpdateState());
}
