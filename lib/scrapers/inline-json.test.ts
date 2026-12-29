// The Layer-1 parsers that read JSON inlined in the page, fed through a fake fetch.
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { sneaksupApi, sneaksupProduct } from "./sneaksup.ts";
import { thenorthfaceApi, thenorthfaceProduct } from "./thenorthface.ts";
import type { ParsedProduct } from "./types";
import { campaignPrice, victoriassecretApi } from "./victoriassecret.ts";

const serve = (t: TestContext, html: string) =>
  t.mock.method(globalThis, "fetch", async () => new Response(html));

const parsed = (brand: ParsedProduct["brand"], url: string): ParsedProduct => ({
  brand,
  productId: "1",
  url,
});
const VS = parsed(
  "victoriassecret",
  "https://www.victoriassecret.com.tr/x-VS1",
);
const TNF = parsed("thenorthface", "https://www.thenorthface.com.tr/x-nf0a1");
const SNEAKSUP = parsed("sneaksup", "https://www.sneaksup.com/x-p-1");

const vsBadge = (...optionBadges: object[]) => [
  { badgeList: [{ productCardId: 7, optionBadges, productBadges: [] }] },
];
const VS_40_OFF = {
  showDiscountedPrice: true,
  nonDiscountPriceToBeDisplayed: 1299,
  discountedPriceToBeDisplayed: 779.4,
};

test("victoriassecretApi reads productDetailModel and the campaign price", async (t) => {
  const html = `<script>var productDetailModel = {"productId":7,"productName":"Sort };","products":[{"satisFiyatiStr":"1.299,00 TL","indirimliFiyatiStr":"0,00 TL"}],
    "productVariantData":[{"tanim":"M","ekSecenekTipiTanim":"Beden","stokAdedi":2}],"productImages":[{"bigImagePath":"https://x/a.jpg"}]};
    globalModel = {};</script>`;
  let campaign = new Response(JSON.stringify(vsBadge(VS_40_OFF)));
  t.mock.method(globalThis, "fetch", async (_: string, init?: RequestInit) =>
    init?.method === "POST" ? campaign : new Response(html),
  );
  const p = await victoriassecretApi(VS);
  assert.equal(p?.name, "Sort };");
  assert.equal(p?.price, 779.4);
  assert.deepEqual(p?.sizes, [{ label: "M", inStock: true }]);

  // Without an answer the price is unknown; stock is still reported.
  campaign = new Response("", { status: 500 });
  const failed = await victoriassecretApi(VS);
  assert.equal(failed?.price, null);
  assert.equal(failed?.inStock, true);
});

test("campaignPrice follows the page's own price rule", async () => {
  const price = (answer: unknown, id: unknown = 7) =>
    campaignPrice(id, 1299, async () => answer);
  assert.equal(await price(vsBadge(VS_40_OFF)), 779.4);
  // No campaign, another product's campaign, "2 for 2400 TL".
  assert.equal(await price([]), 1299);
  assert.equal(await price(vsBadge()), 1299);
  assert.equal(await price(vsBadge(VS_40_OFF), 8), 1299);
  assert.equal(
    await price(vsBadge({ ...VS_40_OFF, showDiscountedPrice: false })),
    1299,
  );
  // Never guess: the list price would look like a rise, then a drop.
  assert.equal(await price({ error: true }), null);
  assert.equal(await price(vsBadge(VS_40_OFF), null), null);
});

test("thenorthfaceApi reads the inline assignments", async (t) => {
  serve(
    t,
    `<script>\r
    window.insider_object.product = {"id":"NF0A1KX7","name":"Mont","unit_sale_price":100,"color":"Siyah"};\r
    this.ProductAttributes = [{"Name":"Beden","Values":[{"Name":"M","StockAvailability":"Stokta var"}]}];  \r
    compare.mainProduct.MergeProductByMpn = null;
    compare.mainProduct.MergeProductByMpn = [{"Url":"https://www.thenorthface.com.tr/y","Sku":"NF0A1XYZ","Mpn":"NF0A1","StockAvailability":true}];
    </script>`,
  );
  const p = await thenorthfaceApi(TNF);
  assert.equal(p?.name, "Mont");
  assert.deepEqual(p?.sizes, [{ label: "M", inStock: true }]);
  assert.deepEqual(p?.colors, ["Siyah", "XYZ"]);
});

const sneaksup = (slugs: string[]) =>
  `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
    props: {
      pageProps: {
        product: {
          productName: "Ayakkabı",
          variants: [{ specValueName: "42", quantity: 1 }],
          relatedVariants: slugs.map((slug, i) => ({
            specValueName: "GRİ",
            slug,
            variantId: i + 1,
          })),
        },
      },
    },
  })}</script>`;

test("sneaksupApi labels colorways that share a name", async (t) => {
  serve(t, sneaksup(["x-553560-026-sneaker-p-1", "x-553560-044-p-2", "x-p-3"]));
  // "x-553560-044-p-2" has no segment between the code and "-p-".
  assert.deepEqual((await sneaksupApi(SNEAKSUP))?.colors, [
    "GRİ (026)",
    "GRİ (2)",
    "GRİ (3)",
  ]);
});

test("sneaksupApi leaves a product without sizes to the page", async (t) => {
  serve(t, sneaksup([]).replace(/"variants":\[.*?\]/, '"variants":[]'));
  assert.equal(await sneaksupApi(SNEAKSUP), null);
});

test("the shared parsers run on their own, as the page script runs them", () => {
  const alone = (fn: unknown) => new Function(`"use strict"; return (${fn})`)();
  const html = sneaksup(["x-553560-026-sneaker-p-1", "x-p-2"]);
  const data = JSON.parse(html.slice(html.indexOf(">") + 1, -9));
  const page = "https://www.sneaksup.com/x-p-1";
  assert.deepEqual(
    alone(sneaksupProduct)(data, page),
    sneaksupProduct(data, page),
  );
  const tnf = `window.insider_object.product = {"id":"NF0A1KX7","name":"Mont"};
    this.ProductAttributes = [{"Name":"Beden","Values":[{"Name":"M"}]}];
    compare.mainProduct.MergeProductByMpn = [{"Sku":"NF0A1XYZ","Mpn":"NF0A1"}];`;
  const product = alone(thenorthfaceProduct)(tnf, TNF.url);
  assert.deepEqual(product, thenorthfaceProduct(tnf, TNF.url));
  assert.deepEqual(product?.colors, ["KX7", "XYZ"]);
});

test("the inline-JSON parsers stay fast on hostile HTML", async (t) => {
  const start = performance.now();
  serve(t, "var productDetailModel={".repeat(200_000));
  assert.equal(await victoriassecretApi(VS), null);
  serve(t, "window.insider_object.product = [".repeat(200_000));
  assert.equal(await thenorthfaceApi(TNF), null);
  const slug = "-111".repeat(100_000);
  serve(t, sneaksup([slug, slug]));
  assert.deepEqual((await sneaksupApi(SNEAKSUP))?.colors, [
    "GRİ (1)",
    "GRİ (2)",
  ]);
  assert.ok(performance.now() - start < 2000);
});
