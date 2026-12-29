"use client";

import { useEffect, useState } from "react";
import { formatPrice } from "@/lib/brands";
import { getApi, hasApi } from "@/lib/client-api";
import type { TrackedProduct } from "@/types/global";

interface PricePoint {
  price: number;
  checkedAt: Date;
}

const W = 640;
const H = 120;
const PAD = 6;

function formatDate(d: Date): string {
  return new Intl.DateTimeFormat("tr-TR", {
    day: "numeric",
    month: "short",
  }).format(d);
}

/**
 * Price line chart from check_history. Shown only for products selected from
 * the watchlist; not rendered at all with fewer than 2 price points. History
 * holds changes only, so the line steps from change to change on a time axis
 * and ends at the last check.
 */
export function PriceHistory({ product }: { product: TrackedProduct }) {
  const { id: productId, currency, lastPrice, lastCheckedAt } = product;
  const [points, setPoints] = useState<PricePoint[]>([]);

  useEffect(() => {
    if (!hasApi()) return;
    let active = true;
    getApi()
      .priceHistory(productId)
      .then((rows) => {
        if (!active) return;
        const history = rows
          .filter((r) => r.price != null)
          .map((r) => ({
            price: r.price!,
            checkedAt: new Date(r.checkedAt),
          }))
          // repo returns newest-first; the chart wants chronological.
          .reverse();
        const now = lastCheckedAt && new Date(lastCheckedAt);
        const end = history.at(-1)?.checkedAt;
        if (lastPrice != null && now && end && now > end) {
          history.push({ price: lastPrice, checkedAt: now });
        }
        setPoints(history);
      })
      .catch(() => {
        // If history can't be read, the chart silently stays hidden.
      });
    return () => {
      active = false;
    };
  }, [productId, lastPrice, lastCheckedAt]);

  if (points.length < 2) return null;

  const prices = points.map((p) => p.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = max - min || 1; // flat line for a constant price
  const last = points[points.length - 1];
  const start = points[0].checkedAt.getTime();
  const time = last.checkedAt.getTime() - start || 1;
  const x = (p: PricePoint) =>
    PAD + ((p.checkedAt.getTime() - start) / time) * (W - PAD * 2);
  const y = (price: number) => PAD + ((max - price) / span) * (H - PAD * 2);
  // A price holds until the next change: draw a step, not a slope.
  const polyline = points
    .flatMap((p, i) => [
      ...(i ? [`${x(p)},${y(points[i - 1].price)}`] : []),
      `${x(p)},${y(p.price)}`,
    ])
    .join(" ");
  const changes = points.filter(
    (p, i) => i > 0 && p.price !== points[i - 1].price,
  ).length;
  const dropped = last.price < points[0].price;

  return (
    <div className="mt-6 border-t border-hairline pt-4">
      <div className="mb-2 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.18em] text-muted">
        <span>
          Price history · {changes} {changes === 1 ? "change" : "changes"}
        </span>
        <span>
          low {formatPrice(min, currency)} · high {formatPrice(max, currency)}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-28 w-full"
        role="img"
        aria-label="Price history chart"
      >
        <line
          x1={PAD}
          y1={y(min)}
          x2={W - PAD}
          y2={y(min)}
          className="stroke-hairline"
          strokeDasharray="3 4"
          strokeWidth={1}
        />
        <polyline
          points={polyline}
          fill="none"
          strokeWidth={1.5}
          className={dropped ? "stroke-price-drop" : "stroke-signal"}
        />
        <circle
          cx={x(last)}
          cy={y(last.price)}
          r={3}
          className={dropped ? "fill-price-drop" : "fill-signal"}
        />
      </svg>
      <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-muted">
        <span>{formatDate(points[0].checkedAt)}</span>
        <span className="text-ink">
          {formatDate(last.checkedAt)} · {formatPrice(last.price, currency)}
        </span>
      </div>
    </div>
  );
}
