/** One entry of the log file. Leaf module: no imports. */

/** Enough for a long stack trace; page data and schema errors can be endless. */
const MAX_CHARS = 8000;

function fmt(v: unknown): string {
  if (typeof v === "string") return v;
  if (v instanceof Error) return v.stack ?? v.message;
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return String(v);
  }
}

/**
 * Formats one entry. Texts can come from a store, so they are cut to a sane
 * length, continuation lines are indented (a new line can't pass for an entry of
 * its own) and other control characters are escaped.
 */
export function logLine(date: Date, level: string, args: unknown[]): string {
  const text = args.map((a) => fmt(a).slice(0, MAX_CHARS + 1)).join(" ");
  const body = (
    text.length > MAX_CHARS ? `${text.slice(0, MAX_CHARS)}… (cut)` : text
  )
    .replace(
      /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029]/g,
      (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`,
    )
    .replace(/\n/g, "\n    ");
  return `${date.toISOString()} [${level}] ${body}\n`;
}
