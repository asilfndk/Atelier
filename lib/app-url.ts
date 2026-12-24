/** URL checks for the scrapers and the Electron navigation and IPC guards. Leaf module: no imports. */

function parse(url: string): URL | null {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

/**
 * True when `url` is one of the app's own pages: same origin as the dev server,
 * or a file inside the packaged `out/` folder. `base` ends with "/".
 */
export function isAppUrl(url: string, base: string): boolean {
  const u = parse(url);
  const b = parse(base);
  if (!u || !b || u.protocol !== b.protocol) return false;
  if (b.protocol === "file:")
    return u.host === b.host && u.pathname.startsWith(b.pathname);
  return u.origin === b.origin;
}

/** True for http(s) URLs only; everything else (custom schemes, file:) is blocked. */
export function isWebUrl(url: string): boolean {
  const p = parse(url)?.protocol;
  return p === "http:" || p === "https:";
}

/**
 * `url` over https: an http link is upgraded, an https link is returned as
 * written. Null for anything else, so no store is ever checked in the clear.
 */
export function httpsUrl(url: string): string | null {
  const u = parse(url);
  if (u?.protocol === "https:") return url;
  if (u?.protocol !== "http:") return null;
  u.protocol = "https:";
  return u.href;
}
