import assert from "node:assert/strict";
import { test } from "node:test";
import { judgePrice, validPrice } from "./price-drop.ts";

test("validPrice refuses prices a store can't mean", () => {
  assert.equal(validPrice(199.9), 199.9);
  for (const v of [0, -5, NaN, Infinity, null, undefined]) {
    assert.equal(validPrice(v), null);
  }
});

test("judgePrice announces ordinary drops at once", () => {
  assert.deepEqual(judgePrice(100, null, false), {
    drop: false,
    lowest: 100,
    suspicious: false,
  });
  assert.deepEqual(judgePrice(50, 100, false), {
    drop: true,
    lowest: 50,
    suspicious: false,
  });
  assert.deepEqual(judgePrice(100, 100, false), {
    drop: false,
    suspicious: false,
  });
});

test("judgePrice needs a second check for a very large drop", () => {
  const first = judgePrice(1, 100, false);
  assert.deepEqual(first, { drop: false, lowest: 100, suspicious: true });
  // A one-off: the price is back, the baseline never moved.
  assert.deepEqual(judgePrice(90, 100, true), {
    drop: true,
    lowest: 90,
    suspicious: false,
  });
  // Confirmed.
  assert.deepEqual(judgePrice(30, 100, true), {
    drop: true,
    lowest: 30,
    suspicious: false,
  });
});
