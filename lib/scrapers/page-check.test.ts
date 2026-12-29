import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeRaw } from "./normalize.ts";
import { assertProductPage } from "./page-check.ts";

const BLOCKED = { name: "Access Denied", price: null, sizes: [] };

test("assertProductPage refuses block pages and server errors", () => {
  for (const status of [403, 429, 500, 503]) {
    assert.throws(() => assertProductPage(status, BLOCKED), /HTTP \d+/);
  }
});

test("assertProductPage refuses a page without product data", () => {
  const titled = { name: "Bakım çalışması", noProduct: true, sizes: [] };
  for (const raw of [null, {}, { name: "", price: null, sizes: [] }, titled]) {
    assert.throws(() => assertProductPage(200, raw), /no product data/);
  }
});

test("assertProductPage lets products, dead links and script errors through", () => {
  // 0: no navigation was seen.
  for (const status of [0, 200]) {
    assert.equal(assertProductPage(status, BLOCKED), BLOCKED);
  }
  for (const status of [404, 410]) {
    assert.deepEqual(assertProductPage(status, BLOCKED), {
      ...BLOCKED,
      gone: true,
    });
  }
  const titled = { name: "Ceket", noProduct: true, price: 100 };
  assert.equal(assertProductPage(200, titled), titled);
  const nameless = { name: "", price: null, sizes: [{ label: "S" }] };
  assert.equal(assertProductPage(200, nameless), nameless);
  // normalizeRaw reports these with the script's own message.
  const failed = { __error: "boom" };
  assert.equal(assertProductPage(200, failed), failed);
});

test("a dead link is news even when the script finds nothing to read", () => {
  const raw = assertProductPage(404, { __error: "Puma data is missing" });
  const r = normalizeRaw(raw) as { gone?: boolean; inStock: boolean };
  assert.deepEqual([r.gone, r.inStock], [true, false]);
});

test("assertProductPage refuses a redirect to another page", () => {
  // A category page: its own name, a listed price and the size filters.
  const category = {
    name: "Eyeliner",
    price: 99,
    sizes: [{ label: "S", inStock: true }],
    noProduct: true,
  };
  const product = { ...category, noProduct: false };
  const check = (raw: unknown, landed: string | null, status = 200) =>
    assertProductPage(status, raw, { asked: "10209614", landed });
  for (const raw of [category, product]) {
    assert.throws(() => check(raw, null), /another page/);
  }
  assert.throws(() => check(category, "eyeliner"), /another page/);
  assert.equal(check(product, "renamed-slug"), product);
  assert.equal(check(category, "10209614"), category);
  assert.deepEqual(check(category, null, 404), { ...category, gone: true });
});
