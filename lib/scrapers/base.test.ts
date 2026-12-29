// ponytail: Node type stripping only runs modules without extensionless or `@/`
// value imports, so only leaf files are testable. Add a bundler step when others need tests.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  meta,
  nextData,
  parseJsonLd,
  parseTrPrice,
  readText,
  resolveImageUrl,
} from "./base.ts";

test("parseTrPrice reads tr-TR numbers", () => {
  const cases: [unknown, number | null][] = [
    ["6.159,00 TL", 6159],
    ["1.234.567", 1234567],
    ["1.234", 1234],
    ["12.50", 12.5],
    ["999,9", 999.9],
    [42.5, 42.5],
    [NaN, null],
    ["", null],
    [null, null],
    ["tükendi", null],
  ];
  for (const [input, want] of cases)
    assert.equal(parseTrPrice(input), want, String(input));
});

test("parseJsonLd accepts raw line breaks inside strings", () => {
  // Victoria's Secret pastes product descriptions in unescaped.
  assert.deepEqual(
    parseJsonLd(
      '{\n\t"name": "Set",\r\n"description": "12 gün\n \n12 koku\\n"}',
    ),
    { name: "Set", description: "12 gün   12 koku\n" },
  );
  assert.equal(parseJsonLd(null), null);
  assert.throws(() => parseJsonLd("{"));
});

test("resolveImageUrl makes URLs absolute and rejects other schemes", () => {
  const base = "https://shop.example/tr/p/1";
  assert.equal(
    resolveImageUrl("//cdn.example/a.jpg", base),
    "https://cdn.example/a.jpg",
  );
  assert.equal(resolveImageUrl("/a.jpg", base), "https://shop.example/a.jpg");
  assert.equal(resolveImageUrl("data:image/png;base64,AA", base), null);
  assert.equal(resolveImageUrl(null, base), null);
  assert.equal(resolveImageUrl("x", "not a url"), null);
});

test("meta finds the tag by any key attribute and escapes the key", () => {
  const html =
    '<meta property="og:title" content="Ceket"><meta name="price" content="10">';
  assert.equal(meta(html, "og:title"), "Ceket");
  assert.equal(meta(html, "price"), "10");
  assert.equal(meta(html, "og.title"), null);
});

test("nextData parses __NEXT_DATA__ and is null when absent", () => {
  const html =
    '<script id="__NEXT_DATA__" type="application/json">{"a":1}</script>';
  assert.deepEqual(nextData(html), { a: 1 });
  assert.equal(nextData("<html></html>"), null);
});

test("readText decodes a split body and stops at the size limit", async () => {
  // Chunks of one byte split every multi-byte character.
  const body = (bytes: Uint8Array, onCancel = () => {}) => {
    let i = 0;
    return new Response(
      new ReadableStream({
        pull(c) {
          if (i < bytes.length) c.enqueue(bytes.slice(i, ++i));
          else c.close();
        },
        cancel: onCancel,
      }),
    );
  };
  const text = "çok şık ₺";
  const bytes = new TextEncoder().encode(text);
  assert.equal(await readText(body(bytes), bytes.length), text);
  assert.equal(await readText(new Response(null)), "");

  let cancelled = false;
  await assert.rejects(
    readText(
      body(bytes, () => (cancelled = true)),
      bytes.length - 1,
    ),
    /larger than/,
  );
  assert.equal(cancelled, true);
});

test("meta reads the tag's own content, in any later position", () => {
  const html =
    '<meta name="price"><meta charset="utf-8" name="price" id="x" content="a > b">';
  assert.equal(meta(html, "price"), "a > b");
  assert.equal(meta('<meta name="price" content="">', "price"), "");
});

test("meta and nextData stay fast on hostile HTML", { timeout: 5000 }, () => {
  const start = performance.now();
  assert.equal(
    meta('<meta name="og:title" '.repeat(200_000), "og:title"),
    null,
  );
  assert.equal(nextData('<script id="__NEXT_DATA__">'.repeat(200_000)), null);
  assert.ok(performance.now() - start < 2000);
});
