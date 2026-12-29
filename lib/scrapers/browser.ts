import { isWebUrl } from "../app-url";
import { checkAdidasPage } from "./adidas";
import { normalizeRaw } from "./normalize";
import { assertProductPage } from "./page-check";
import { productStockSchema, type ProductStock } from "./types";

/**
 * Layer 2 — scraping with a hidden Electron BrowserWindow.
 *
 * Runs only in the Electron main process (BrowserWindow lives there).
 * Each brand scraper provides a `pageScript` executed inside the page; the
 * script reads raw product data from the page's DOM/state and returns it.
 * The result is normalized here and validated with `productStockSchema`.
 */

/** Where a page script leaves its JSON result, and the world that reads it. */
const RESULT_ATTR = "data-atelier-result";
const ISOLATED_WORLD = 1000;
/** A large product (500 variants) stays well below this. */
const MAX_RESULT_CHARS = 2 * 1024 * 1024;

// Simple concurrency limit so we do not open many windows at once and strain memory/the brand.
const MAX_CONCURRENT = 2;
let active = 0;
const queue: Array<() => void> = [];

// `front`: an interactive check (paste, click) jumps ahead of queued background scrapes.
async function acquire(front = false): Promise<void> {
  if (active < MAX_CONCURRENT) {
    active++;
    return;
  }
  await new Promise<void>((resolve) =>
    queue[front ? "unshift" : "push"](resolve),
  );
  active++;
}

function release(): void {
  active--;
  const next = queue.shift();
  if (next) next();
}

// Lazy-load Electron: keeps the import from blowing up in a Node-only environment (smoke test).
type ElectronModule = typeof import("electron");
function loadElectron(): ElectronModule {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("electron") as ElectronModule;
  } catch {
    throw new Error(
      "BrowserWindow scraping is only available in the Electron main process.",
    );
  }
}

/**
 * Cancel image/media/font requests: extraction only reads DOM + JSON-LD
 * (imageUrl comes from meta too), cutting the page load substantially.
 * script/css/xhr stay allowed — SPA state and the Akamai sensor must keep working.
 */
function blockHeavyResources(win: import("electron").BrowserWindow): void {
  win.webContents.session.webRequest.onBeforeRequest(
    { urls: ["*://*/*"] },
    (details, cb) => {
      const t = details.resourceType;
      cb({ cancel: t === "image" || t === "media" || t === "font" });
    },
  );
}

/**
 * Store pages run untrusted JS: refuse every permission (notifications,
 * external-protocol handoff to macOS, media...). Set once per session.
 */
const lockedSessions = new WeakSet<import("electron").Session>();
function lockDownSession(ses: import("electron").Session): void {
  if (lockedSessions.has(ses)) return;
  lockedSessions.add(ses);
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  ses.setPermissionCheckHandler(() => false);
  // No page may start a download: it would open a Save dialog out of nowhere.
  ses.on("will-download", (e) => e.preventDefault());
}

/** Realistic browser headers to get past Akamai bot protection (once per session). */
function applyRealisticHeaders(win: import("electron").BrowserWindow): void {
  win.webContents.session.webRequest.onBeforeSendHeaders((details, cb) => {
    const h = details.requestHeaders;
    h["Accept-Language"] = "tr-TR,tr;q=0.9,en;q=0.8";
    h["Accept"] =
      "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8";
    h["sec-ch-ua"] =
      '"Chromium";v="124", "Google Chrome";v="124", "Not-A.Brand";v="99"';
    h["sec-ch-ua-mobile"] = "?0";
    h["sec-ch-ua-platform"] = '"macOS"';
    h["Upgrade-Insecure-Requests"] = "1";
    cb({ requestHeaders: h });
  });
}

interface ScrapeOptions {
  /** Jump the queue */
  interactive?: boolean;
  /**
   * In-page JS expression that is truthy once the page state is populated
   * (default: a JSON-LD script exists)
   */
  ready?: string;
  /** Reads the product id from a URL; null when it isn't a product page */
  productId?: (url: string) => string | null;
}

export async function scrapeWithBrowser(
  url: string,
  pageScript: string,
  opts: ScrapeOptions = {},
  // Budget must cover load + settle + in-page waits: the itxrest scripts
  // (P&B/Lefties) alone may spend ~10s discovering endpoints.
  timeoutMs = 35000,
): Promise<ProductStock> {
  // loadURL is not covered by the navigation guards below: never open file: and the like.
  if (!isWebUrl(url)) throw new Error("Only http(s) pages can be checked.");
  const { BrowserWindow } = loadElectron();

  const adidas = /(^|\.)adidas\.com\.tr$/.test(new URL(url).hostname);
  // Adidas needs the running Chromium version and native request headers.
  const major = adidas ? process.versions.chrome.split(".")[0] : "124";
  const userAgent = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;
  await acquire(opts.interactive);
  let win: import("electron").BrowserWindow | null = null;

  try {
    win = new BrowserWindow({
      show: false,
      width: 1280,
      height: 900,
      webPreferences: {
        // offscreen is not needed for DOM scraping and is fragile in some
        // environments; a plain hidden window is more reliable.
        nodeIntegration: false,
        contextIsolation: true,
        // Separate session: keeps the header hook and resource filter from
        // leaking into the main window's session (Next.js content, product images).
        // Header hooks apply to the entire session, including concurrent checks.
        partition: adidas ? "scrape-adidas" : "scrape",
      },
    });
    win.webContents.setUserAgent(userAgent);
    lockDownSession(win.webContents.session);
    // No popups, and the main frame stays on http(s): store redirects and
    // re-navigations still work, custom schemes and file: are dropped.
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    const webOnly = (e: { url: string; preventDefault(): void }) => {
      if (!isWebUrl(e.url)) e.preventDefault();
    };
    win.webContents.on("will-navigate", webOnly);
    win.webContents.on("will-redirect", webOnly);
    if (!adidas) applyRealisticHeaders(win);
    blockHeavyResources(win);

    const raw = await withTimeout(
      loadAndExtract(win, url, pageScript, adidas, opts),
      timeoutMs,
    );

    const normalized = normalizeRaw(raw);
    const parsed = productStockSchema.safeParse(normalized);
    if (!parsed.success) {
      throw new Error(
        `Page data does not match the schema: ${parsed.error.message}`,
      );
    }
    return parsed.data;
  } finally {
    if (win && !win.isDestroyed()) win.destroy();
    release();
  }
}

async function loadAndExtract(
  win: import("electron").BrowserWindow,
  url: string,
  pageScript: string,
  adidas: boolean,
  { ready, productId }: Pick<ScrapeOptions, "ready" | "productId">,
): Promise<unknown> {
  // On ERR_ABORTED (locale redirect) and ERR_FAILED (a failed sub-resource/redirect
  // marks the main frame "failed") the DOM still renders — swallow and continue
  // extraction. Only propagate real network/internal errors (DNS, no connection).
  const SOFT_LOAD_ERRORS = new Set(["ERR_ABORTED", "ERR_FAILED"]);
  // loadURL is tied to did-finish-load: on heavy pages (Zara — analytics, bot
  // sensors, long-running requests) it may never resolve within the timeout.
  // The DOM is enough for extraction — race against dom-ready and continue with
  // whichever comes first.
  let status = 0;
  win.webContents.on("did-navigate", (_, __, code) => {
    status = code;
  });
  const domReady = () =>
    new Promise<void>((resolve) =>
      win.webContents.once("dom-ready", () => resolve()),
    );
  const initialDom = domReady();
  const load = win.loadURL(url).catch((e: { code?: string }) => {
    if (e?.code && !SOFT_LOAD_ERRORS.has(e.code)) throw e;
  });
  await Promise.race([load, initialDom]);
  // If dom-ready wins the race, load may be left orphaned and reject — swallow it.
  void load.catch(() => {});
  if (adidas) {
    await checkAdidasPage(status, async () => {
      const readyAfterReload = domReady();
      win.webContents.reload();
      await readyAfterReload;
      return status;
    });
  }
  // Probe the page; a navigation mid-call leaves executeJavaScript pending
  // forever, so cap each probe at 2s (null = no answer).
  // webContents.executeJavaScript also waits for did-stop-loading, which lets
  // late self re-navigations (Watsons) settle before the brand script runs.
  // The Cloudflare check passes `now`: it runs in the main frame right away,
  // since a page that is still loading (challenge, Tommy) would otherwise
  // answer null on every try and the loop below burned the whole budget.
  // The main frame throws synchronously ("Object has been destroyed") while a
  // navigation swaps it, so the call runs inside .then to land in .catch.
  const probe = (js: string, now = false): Promise<unknown> =>
    Promise.race([
      Promise.resolve()
        .then(() =>
          now
            ? win.webContents.mainFrame.executeJavaScript(js)
            : win.webContents.executeJavaScript(js),
        )
        .catch(() => null),
      new Promise((r) => setTimeout(() => r(null), 2000)),
    ]);
  // Cloudflare interstitial (Boyner: "Bir dakika lütfen..."): dom-ready fires
  // for the challenge page itself. In a hidden window it never solves on its
  // own, but a reload passes once the first hit has set CF's cookies — reload
  // at 2s and 10s. No answer (null) = mid-navigation: keep waiting, never reload.
  for (let i = 0; i < 40; i++) {
    const challenged = await probe(
      `!!(window._cf_chl_opt || document.getElementById('challenge-form')
        || /^(bir dakika|just a moment)/i.test(document.title))`,
      true,
    );
    if (challenged === false) break;
    if (challenged && (i === 4 || i === 20)) win.webContents.reload();
    await new Promise((r) => setTimeout(r, 500));
  }
  // Wait for the page to populate its JS state — poll for JSON-LD (or the
  // scraper's own `ready` check) instead of a flat sleep so ready pages don't
  // pay the full 3s.
  for (let i = 0; i < 10; i++) {
    const isReady = await probe(
      `!!(${ready ?? `document.querySelector('script[type="application/ld+json"]')`})`,
    );
    if (isReady) break;
    await new Promise((r) => setTimeout(r, 300));
  }
  // async wrapper: brand scripts may await to open the size panel.
  // The result is not returned from the page's own world, which can replace any
  // builtin and hand the main process an endless value. It is left in the DOM as
  // JSON, and an isolated world, with builtins the page can't touch, measures it first.
  const run = async (): Promise<unknown> => {
    await win.webContents.executeJavaScript(
      `(async function(){
         // The link asked for: a page may rewrite its own address.
         const __url = ${JSON.stringify(url)};
         const __sleep = (ms) => new Promise(r => setTimeout(r, ms));
         const __result = await (async function(){
           try { ${pageScript} } catch (e) { return { __error: String(e) }; }
         })();
         document.documentElement.setAttribute(${JSON.stringify(RESULT_ATTR)}, JSON.stringify(__result) ?? "null");
         return true;
       })()`,
    );
    const json: unknown =
      await win.webContents.executeJavaScriptInIsolatedWorld(ISOLATED_WORLD, [
        {
          code: `(() => {
            const s = document.documentElement.getAttribute(${JSON.stringify(RESULT_ATTR)});
            return s === null || s.length > ${MAX_RESULT_CHARS} ? null : s;
          })()`,
        },
      ]);
    if (typeof json !== "string") {
      throw new Error("The page returned no data or too much of it.");
    }
    return JSON.parse(json);
  };
  // A late main-frame navigation (Watsons re-navigates once or twice ~1s after
  // the first load) destroys the context mid-script and the promise never
  // settles — re-run on each new document; withTimeout bounds the loop.
  const NAV = Symbol("nav");
  for (;;) {
    const renavigated = new Promise<typeof NAV>((resolve) =>
      win.webContents.once("did-navigate", () => resolve(NAV)),
    );
    const res = await Promise.race([run(), renavigated]);
    if (res !== NAV) {
      const asked = productId?.(url);
      return assertProductPage(
        status,
        res,
        asked
          ? { asked, landed: productId!(win.webContents.getURL()) }
          : undefined,
      );
    }
    await new Promise<void>((r) =>
      win.webContents.once("dom-ready", () => r()),
    );
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  // Clear the timer once the race settles — a leftover 35s timeout would pin
  // the event loop after every successful scrape.
  let timer: NodeJS.Timeout;
  return Promise.race([
    p,
    new Promise<T>((_, reject) => {
      timer = setTimeout(
        () =>
          reject(
            new Error(`The check timed out after ${Math.round(ms / 1000)}s.`),
          ),
        ms,
      );
    }),
  ]).finally(() => clearTimeout(timer));
}
