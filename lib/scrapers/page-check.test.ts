import assert from "node:assert/strict";
import { test } from "node:test";
import { assertProductPage } from "./page-check.ts";

const BLOCKED = { name: "Access Denied", price: null, sizes: [] };

test("assertProductPage refuses block pages and server errors", () => {
  for (const status of [403, 429, 500, 503]) {
    assert.throws(() => assertProductPage(status, BLOCKED), /HTTP \d+/);
  }
});

test("assertProductPage refuses a page without product data", () => {
  const titled = { name: "Bakım çalışması", titleOnly: true, sizes: [] };
  for (const raw of [null, {}, { name: "", price: null, sizes: [] }, titled]) {
    assert.throws(() => assertProductPage(200, raw), /no product data/);
  }
});

test("assertProductPage lets products, dead links and script errors through", () => {
  // 0: no navigation was seen.
  for (const status of [0, 200, 404, 410]) {
    assert.equal(assertProductPage(status, BLOCKED), BLOCKED);
  }
  const titled = { name: "Ceket", titleOnly: true, price: 100 };
  assert.equal(assertProductPage(200, titled), titled);
  const nameless = { name: "", price: null, sizes: [{ label: "S" }] };
  assert.equal(assertProductPage(200, nameless), nameless);
  // normalizeRaw reports these with the script's own message.
  const failed = { __error: "boom" };
  assert.equal(assertProductPage(200, failed), failed);
});
