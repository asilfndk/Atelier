import assert from "node:assert/strict";
import { test } from "node:test";
import { judgeStock, targetSizeOf } from "./restock.ts";

/** Feeds checks in order, recording each like the scheduler; true = an alert. */
function alerts(
  targetSize: string | null,
  checks: Parameters<typeof judgeStock>[1][],
): boolean[] {
  let lastInStock: boolean | null = false;
  return checks.map((res) => {
    const verdict = judgeStock({ targetSize, lastInStock }, res);
    lastInStock = verdict.inStock;
    return verdict.restocked;
  });
}
const m = (inStock: boolean) => [
  { label: "S", inStock: true },
  { label: "M", inStock },
];

test("a restock is announced once", () => {
  const out = { inStock: false, sizes: [] };
  const back = { inStock: true, sizes: [] };
  assert.deepEqual(alerts(null, [out, back, back, out, back]), [
    ...[false, true, false, false, true],
  ]);
});

test("only the target size counts", () => {
  assert.deepEqual(
    alerts("m", [
      { inStock: true, sizes: m(false) },
      { inStock: true, sizes: m(true) },
      { inStock: true, sizes: m(true) },
    ]),
    [false, true, false],
  );
});

test("a missing size list keeps the last state", () => {
  const none = { inStock: false, sizes: [] };
  const back = { inStock: true, sizes: m(true) };
  assert.deepEqual(alerts("M", [back, none, back]), [true, false, false]);
  // Not in the list: sold out.
  assert.deepEqual(judgeStock({ targetSize: "XL", lastInStock: true }, back), {
    inStock: false,
    restocked: false,
  });
});

test("a product no longer sold is out of stock in every size", () => {
  const gone = { inStock: true, sizes: [], gone: true };
  const back = { inStock: true, sizes: m(true) };
  assert.deepEqual(alerts("M", [back, gone, back]), [true, false, true]);
  assert.deepEqual(alerts(null, [back, gone, back]), [true, false, true]);
});

test("targetSizeOf ignores case and needs a target", () => {
  assert.equal(targetSizeOf("m", m(true))?.label, "M");
  assert.equal(targetSizeOf(null, m(true)), undefined);
});
