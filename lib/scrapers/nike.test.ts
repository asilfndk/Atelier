import assert from "node:assert/strict";
import { test } from "node:test";
import { offSaleStock } from "./nike.ts";

// Trimmed `product_feed/threads/v3` objects, as Nike TR served them on 2026-12-14.
const feed = (status: string) => [
  {
    productInfo: [
      {
        merchProduct: { styleColor: "IM9145-001", status: "ACTIVE" },
        productContent: { fullTitle: "Other colorway" },
      },
      {
        merchProduct: { styleColor: "IM9145-010", status },
        merchPrice: { currentPrice: 15999, currency: "TRY" },
        productContent: { fullTitle: "Jordan Flight Erkek Varsity Ceket" },
        skus: [{ nikeSize: "S" }, { nikeSize: "M Tall" }],
      },
    ],
  },
];

test("offSaleStock reports an INACTIVE style as out of stock", () => {
  assert.deepEqual(offSaleStock(feed("INACTIVE"), "IM9145-010"), {
    name: "Jordan Flight Erkek Varsity Ceket",
    price: 15999,
    currency: "TRY",
    imageUrl: null,
    colors: [],
    sizes: [
      { label: "S", inStock: false },
      { label: "M · Tall", inStock: false },
    ],
    inStock: false,
  });
});

test("offSaleStock gives up on an active or unknown style", () => {
  assert.equal(offSaleStock(feed("ACTIVE"), "IM9145-010"), null);
  assert.equal(offSaleStock(feed("INACTIVE"), "ZZ9999-999"), null);
  assert.equal(offSaleStock([], "IM9145-010"), null);
  assert.equal(offSaleStock(undefined, "IM9145-010"), null);
});
