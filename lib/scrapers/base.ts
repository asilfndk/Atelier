import type { ProductStock } from "./types";

/** Shared HTTP headers that make requests look like a browser */
export const BROWSER_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Accept: "application/json, text/plain, */*",
  "Accept-Language": "tr-TR,tr;q=0.9,en;q=0.8",
};

/**
 * Resolve the image URL to an absolute https URL. Protocol-relative ("//host/x")
 * and root-relative ("/x") values are resolved against the product URL; in the
 * packaged app the renderer loads from a file:// origin, so raw values fail to load.
 */
export function resolveImageUrl(
  imageUrl: string | null,
  baseUrl: string,
): string | null {
  if (!imageUrl) return null;
  try {
    const u = new URL(imageUrl, baseUrl);
    return u.protocol === "http:" || u.protocol === "https:"
      ? u.toString()
      : null;
  } catch {
    return null;
  }
}

/** Well above any product page or API answer; a larger body is an attack or a broken store. */
export const MAX_BODY_BYTES = 10 * 1024 * 1024;

/** The response body as text; stops reading and throws once it passes `maxBytes`. */
export async function readText(
  res: Response,
  maxBytes = MAX_BODY_BYTES,
): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    // Counted after decompression, so a gzip bomb is caught too.
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new Error(`Response is larger than ${maxBytes} bytes`);
    }
    text += decoder.decode(value, { stream: true });
  }
}

/**
 * fetch + timeout helper (for internal API calls); throws on a non-2xx status
 * or an oversized body
 */
export async function fetchText(
  url: string,
  timeoutMs = 8000,
  headers: Record<string, string> = {},
): Promise<string> {
  const res = await fetch(url, {
    headers: { ...BROWSER_HEADERS, ...headers },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return readText(res);
}

export const fetchJson = async (
  ...args: Parameters<typeof fetchText>
): Promise<unknown> => JSON.parse(await fetchText(...args)) as unknown;

// Store HTML is untrusted and parsed in the main process: scan it with indexOf or
// split. A regex that can restart at every tag takes minutes on a crafted page.

/** The parsed `__NEXT_DATA__` script of a Next.js page (null when absent) */
export function nextData(html: string) {
  const tag = html.indexOf('<script id="__NEXT_DATA__"');
  const start = tag < 0 ? -1 : html.indexOf(">", tag);
  const end = start < 0 ? -1 : html.indexOf("</script>", start);
  return end < 0 ? null : JSON.parse(html.slice(start + 1, end));
}

/** A `<meta property|itemprop|name="key" content="…">` value (null when absent) */
export function meta(html: string, key: string): string | null {
  const k = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const attr = new RegExp(`(?:property|itemprop|name)="${k}"`);
  const open = 'content="';
  for (const tag of html.split("<meta").slice(1)) {
    const at = tag.split(">", 1)[0].search(attr);
    if (at < 0) continue;
    const content = tag.indexOf(open, at);
    // A ">" before the attribute means it belongs to a later tag.
    if (content < 0 || tag.slice(at, content).includes(">")) continue;
    const end = tag.indexOf('"', content + open.length);
    if (end >= 0) return tag.slice(content + open.length, end);
  }
  return null;
}

/** tr-TR price: "6.159,00" = 6159 (dot = thousands, comma = decimal); port of page-script's parseTRNumber */
export function parseTrPrice(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let s = String(v ?? "").replace(/[^\d.,]/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, "");
  else if (/^\d{1,3}\.\d{3}$/.test(s)) s = s.replace(".", "");
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

/**
 * JSON-LD as stores really write it: raw line breaks and tabs inside a string
 * (Victoria's Secret descriptions) are invalid JSON and would lose the whole
 * product. Serialized into the page script, so it must stay self-contained.
 */
export function parseJsonLd(text: string | null): unknown {
  return JSON.parse((text || "null").replace(/[\u0000-\u001f]/g, " "));
}

/** A product the store no longer sells, named after its link's words: "ince-hirka" → "Ince Hirka" */
export const goneProduct = (slug: string): ProductStock => ({
  name: slug
    .replaceAll("-", " ")
    .replace(/(^| )[a-z]/g, (c) => c.toUpperCase()),
  price: null,
  currency: "TRY",
  imageUrl: null,
  colors: [],
  sizes: [],
  inStock: false,
  gone: true,
});
