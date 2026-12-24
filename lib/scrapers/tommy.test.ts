import assert from "node:assert/strict";
import { test } from "node:test";
import { tommySizes } from "./tommy.ts";

// Trimmed size anchors as tr.tommy.com served them on 2026-12-14.
const html = `
<a class="no-stock " data-stock="0" data-spec2="118311" data-js="size-item">S</a>
<a class=" " data-stock="7" data-spec2="118310" data-js="size-item">M</a>
<a class="no-stock " data-stock="0" data-js="size-item">L</a>
<a class=" " data-stock="1" data-js="size-item"> XL </a>
<a class=" " data-stock="7" data-js="size-item">M</a>
<a data-js="drop-item" data-stock="3">30</a>`;

test("tommySizes reads per-size stock from data-stock", () => {
  assert.deepEqual(tommySizes(html), [
    { label: "S", inStock: false },
    { label: "M", inStock: true },
    { label: "L", inStock: false },
    { label: "XL", inStock: true },
  ]);
});

test("tommySizes decodes entities in labels", () => {
  assert.deepEqual(
    tommySizes('<a data-stock="2" data-js="size-item">T&#220;M</a>'),
    [{ label: "TÜM", inStock: true }],
  );
});

test("tommySizes stays fast on hostile HTML", { timeout: 5000 }, () => {
  const start = performance.now();
  assert.deepEqual(tommySizes('<a data-js="size-item" '.repeat(200_000)), []);
  assert.ok(performance.now() - start < 2000);
});
