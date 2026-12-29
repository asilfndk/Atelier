import assert from "node:assert/strict";
import { test } from "node:test";
import { nikeApi, offSaleStock } from "./nike.ts";

const LINK =
  "https://www.nike.com/tr/t/jordan-flight-erkek-varsity-ceket-BlTKTrj7";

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
  assert.deepEqual(offSaleStock(feed("INACTIVE"), `${LINK}/IM9145-010`), {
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
    gone: true,
  });
});

test("offSaleStock names a style the feed doesn't know after its link", () => {
  const unknown = offSaleStock([], `${LINK}/IM9145-321`);
  assert.equal(unknown?.name, "Jordan Flight Erkek Varsity Ceket");
  assert.deepEqual([unknown?.inStock, unknown?.gone], [false, true]);
});

test("offSaleStock gives up on an active style or no answer", () => {
  assert.equal(offSaleStock(feed("ACTIVE"), `${LINK}/IM9145-010`), null);
  const both = [...feed("INACTIVE"), ...feed("ACTIVE")];
  assert.equal(offSaleStock(both, `${LINK}/IM9145-010`), null);
  assert.equal(offSaleStock(undefined, `${LINK}/IM9145-010`), null);
});

const product = (styleColor: string) => ({
  styleColor,
  colorDescription: styleColor,
  prices: { currentPrice: 6399, currency: "TRY" },
  productInfo: { fullTitle: "Jordan Flight Wings" },
  sizes: [{ label: "M", gtins: [{ gtin: styleColor }] }],
});

/** nikeApi against a store whose page shows IM9191-010 */
async function check(link: string, listed: string[], feedStatus?: string) {
  const props = {
    selectedProduct: product("IM9191-010"),
    productGroups: [
      { products: Object.fromEntries(listed.map((c) => [c, product(c)])) },
    ],
  };
  const real = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes("product_feed")) {
      const objects = feedStatus
        ? [
            {
              productInfo: [
                {
                  merchProduct: {
                    styleColor: "IM9191-321",
                    status: feedStatus,
                  },
                },
              ],
            },
          ]
        : [];
      return Response.json({ objects });
    }
    if (url.includes("available_gtins")) {
      const gtin = /styleColor\(([^)]+)/.exec(url)?.[1];
      return Response.json({ objects: [{ gtin, available: true }] });
    }
    return new Response(
      `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: props } })}</script>`,
    );
  };
  try {
    return await nikeApi({
      brand: "nike",
      productId: "x",
      url: `https://www.nike.com/tr/t/jordan-flight-wings-EAiyhKFf${link}`,
    });
  } finally {
    globalThis.fetch = real;
  }
}

test("nikeApi never reports another color's stock", async () => {
  const only = ["IM9191-010"];
  const gone = await check("/IM9191-321", only);
  assert.deepEqual([gone?.inStock, gone?.price], [false, null]);
  assert.equal(gone?.gone, true);
  assert.equal(await check("/IM9191-321", only, "ACTIVE"), null);
  // The page's own color and the canonical link still work.
  for (const link of ["/IM9191-010", "/im9191-010/?x=1", ""]) {
    const own = await check(link, only);
    assert.deepEqual([own?.inStock, own?.price], [true, 6399]);
  }
  // Listed on the page, only not the one it opened with.
  const listed = await check("/IM9191-321", [...only, "IM9191-321"]);
  assert.equal(listed?.inStock, true);
  assert.equal(listed?.colorVariants?.length, 2);
});
