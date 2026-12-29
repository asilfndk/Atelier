import assert from "node:assert/strict";
import { test } from "node:test";
import { lesbenjaminsProduct } from "./lesbenjamins.ts";

const URL_BASE = "https://lesbenjamins.com/collections/x/products/tee";
const DATA = {
  title: "Tee",
  price: 100000,
  available: true,
  options: [{ name: "Renk" }, { name: "Beden" }],
  images: ["//cdn.shopify.com/a.jpg"],
  variants: [
    { id: 1, option1: "Siyah", option2: "S", available: true, price: 100000 },
    { id: 2, option1: "Beyaz", option2: "S", available: false, price: 120000 },
  ],
};

test("lesbenjaminsProduct reads the color in the link", () => {
  const p = lesbenjaminsProduct(DATA, `${URL_BASE}?variant=2`);
  assert.deepEqual(p?.colors, ["Beyaz", "Siyah"]);
  assert.equal(p?.inStock, false);
  assert.equal(p?.price, 1200);
  assert.equal(p?.imageUrl, "https://cdn.shopify.com/a.jpg");
  assert.equal(lesbenjaminsProduct(DATA, URL_BASE)?.colors[0], "Siyah");
});

test("lesbenjaminsProduct refuses a color that is no longer sold", () => {
  assert.throws(
    () => lesbenjaminsProduct(DATA, `${URL_BASE}?variant=3`),
    /requested color is missing/,
  );
  // Without colors the id only names a size.
  const plain = { ...DATA, options: [{ name: "Beden" }] };
  assert.equal(
    lesbenjaminsProduct(plain, `${URL_BASE}?variant=3`)?.name,
    "Tee",
  );
});

test("the shared parser runs on its own, as the page script runs it", () => {
  const alone = new Function(`return ${lesbenjaminsProduct}`)();
  const url = `${URL_BASE}?variant=2`;
  assert.deepEqual(alone(DATA, url), lesbenjaminsProduct(DATA, url));
});
