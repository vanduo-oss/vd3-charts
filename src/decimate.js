// LTTB (Largest-Triangle-Three-Buckets) downsampling for dense series.
//
// Clean-room implementation from the published algorithm description
// (Sveinn Steinarsson's thesis, 2013): bucket the x-sorted points, always keep
// the first and last point, and inside every bucket keep the point that forms
// the largest triangle with the previously kept point and the average of the
// next bucket. This preserves visual peaks far better than uniform sampling.
// On top of the classic algorithm we pin the global y extrema into the
// selection so the rendered line can never lose the chart's true max/min.
//
// Pure module: no DOM, no window — safe to import in Node (`./core` bundles it).

import { isFiniteNumber } from './util.js';

/** Default in-view point count above which line/area/scatter decimate. */
export const DEFAULT_DECIMATION_THRESHOLD = 2000;

/**
 * Resolve the `decimation` option to a point threshold (or `null` = off).
 * `decimation: false` disables; `undefined` uses the default threshold;
 * `{ threshold }` overrides it (non-numeric/ < 3 disables).
 */
export function resolveDecimationThreshold(decimation) {
  if (decimation === false) return null;
  if (decimation == null) return DEFAULT_DECIMATION_THRESHOLD;
  if (typeof decimation === 'object') {
    const threshold = decimation.threshold;
    if (threshold == null) return DEFAULT_DECIMATION_THRESHOLD;
    return isFiniteNumber(threshold) && threshold >= 3 ? Math.floor(threshold) : null;
  }
  return DEFAULT_DECIMATION_THRESHOLD;
}

/**
 * Indices (into `points`) selected by LTTB, in the original point order.
 * `points` are `{ x, y }` pixel coordinates; x-sorted internally, output
 * re-ordered to the input order so the drawn path keeps the data order.
 * Always keeps the first/last point and the global y extrema; result length
 * is at most `threshold`.
 */
export function lttbIndices(points, threshold) {
  const n = points.length;
  if (!Array.isArray(points) || n === 0) return [];
  if (!isFiniteNumber(threshold) || threshold >= n) {
    return points.map((_, i) => i);
  }
  threshold = Math.floor(threshold);
  if (threshold < 1) return [];
  if (threshold === 1) return [0];
  if (threshold === 2) return [0, n - 1];

  // Work on an x-sorted view, remembering original indices.
  const order = points.map((point, i) => i);
  order.sort((a, b) => points[a].x - points[b].x || a - b);
  const sorted = order.map((i) => points[i]);

  const bucketCount = threshold - 2; // first + last are pinned
  const every = (n - 2) / bucketCount;
  const selected = [0];
  let anchor = 0; // index (in sorted) of the previously selected point
  for (let bucket = 0; bucket < bucketCount; bucket += 1) {
    const rangeStart = 1 + Math.floor(bucket * every);
    const rangeEnd = Math.min(n - 1, 1 + Math.floor((bucket + 1) * every));
    // Average point of the NEXT bucket (the last bucket averages the final point).
    const nextStart = 1 + Math.floor((bucket + 1) * every);
    const nextEnd = Math.min(n - 1, 1 + Math.floor((bucket + 2) * every));
    let avgX = 0;
    let avgY = 0;
    let avgCount = 0;
    for (let k = nextStart; k < nextEnd; k += 1) {
      avgX += sorted[k].x;
      avgY += sorted[k].y;
      avgCount += 1;
    }
    if (!avgCount) {
      avgX = sorted[n - 1].x;
      avgY = sorted[n - 1].y;
      avgCount = 1;
    }
    avgX /= avgCount;
    avgY /= avgCount;

    let best = -1;
    let bestArea = -1;
    for (let k = rangeStart; k < rangeEnd && k < n - 1; k += 1) {
      const area = Math.abs(
        (sorted[anchor].x - avgX) * (sorted[k].y - sorted[anchor].y) -
          (sorted[anchor].x - sorted[k].x) * (avgY - sorted[anchor].y),
      );
      if (area > bestArea) {
        bestArea = area;
        best = k;
      }
    }
    if (best < 0) best = Math.min(rangeStart, n - 2);
    selected.push(best);
    anchor = best;
  }
  selected.push(n - 1);

  // Pin the global y extrema (largest and smallest pixel y) into the selection
  // by swapping them into their own bucket's pick, so a decimated path always
  // preserves the chart's true maximum/minimum pixel.
  const chosen = new Set(selected);
  const pinExtremum = (extremeIndex) => {
    if (chosen.has(extremeIndex)) return;
    let bucket = Math.floor((extremeIndex - 1) / every);
    bucket = Math.max(0, Math.min(bucketCount - 1, bucket));
    selected[1 + bucket] = extremeIndex;
    chosen.add(extremeIndex);
  };
  let minY = 0;
  let maxY = 0;
  for (let k = 1; k < n - 1; k += 1) {
    if (sorted[k].y < sorted[minY].y) minY = k;
    if (sorted[k].y > sorted[maxY].y) maxY = k;
  }
  if (minY !== 0 && minY !== n - 1) pinExtremum(minY);
  if (maxY !== 0 && maxY !== n - 1 && maxY !== minY) pinExtremum(maxY);

  // Back to original order.
  const original = selected.map((k) => order[k]);
  original.sort((a, b) => a - b);
  return original;
}

/**
 * LTTB-downsample `points` (`{ x, y }[]`) to at most `threshold` points,
 * keeping first/last and the global y extrema. Returns the input array
 * unchanged when `threshold >= points.length`.
 */
export function lttb(points, threshold) {
  if (!Array.isArray(points)) return [];
  return lttbIndices(points, threshold).map((i) => points[i]);
}

/**
 * Apply the `decimation` option to a point list: returns the list unchanged
 * when decimation is off or the list fits the threshold, otherwise the LTTB
 * subset. Input order is preserved.
 */
export function decimatePoints(points, decimation) {
  if (!Array.isArray(points)) return points;
  const threshold = resolveDecimationThreshold(decimation);
  if (!threshold || points.length <= threshold) return points;
  // LTTB needs finite coordinates; points with gaps are left untouched.
  const decimable = points.every((p) => p && isFiniteNumber(p.x) && isFiniteNumber(p.y));
  if (!decimable) return points;
  return lttb(points, threshold);
}
