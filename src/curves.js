// (split from core.js — see git history for the original single-file layout)
// SVG path builders for lines, areas, and arcs. Pure (no DOM).

import { isFiniteNumber } from './util.js';

const TAU = Math.PI * 2;
const ARC_EPSILON = 0.0001;

function finitePoints(points) {
  return points.filter((point) => isFiniteNumber(point.x) && isFiniteNumber(point.y));
}

/**
 * Split points into subpaths at null/non-finite y gaps when `connectNulls` is
 * false; otherwise bridge the gaps (1.x default behavior).
 */
function segmentPoints(points, connectNulls) {
  if (connectNulls) return [finitePoints(points)];
  const segments = [];
  let current = [];
  points.forEach((point) => {
    if (isFiniteNumber(point.x) && isFiniteNumber(point.y)) {
      current.push(point);
    } else if (current.length) {
      segments.push(current);
      current = [];
    }
  });
  if (current.length) segments.push(current);
  return segments;
}

/** Fritsch–Carlson monotone cubic interpolation tangents. */
function monotoneTangents(points) {
  const n = points.length;
  if (n < 2) return [];
  const dx = [];
  const dy = [];
  const slope = [];
  for (let i = 0; i < n - 1; i += 1) {
    dx.push(points[i + 1].x - points[i].x);
    dy.push(points[i + 1].y - points[i].y);
    slope.push(dx[i] === 0 ? 0 : dy[i] / dx[i]);
  }
  const tangents = new Array(n).fill(0);
  tangents[0] = slope[0];
  tangents[n - 1] = slope[n - 2];
  for (let i = 1; i < n - 1; i += 1) {
    if (slope[i - 1] * slope[i] <= 0) {
      tangents[i] = 0;
    } else {
      const w1 = 2 * dx[i] + dx[i - 1];
      const w2 = dx[i] + 2 * dx[i - 1];
      tangents[i] = (w1 + w2) / (w1 / slope[i - 1] + w2 / slope[i]);
    }
  }
  return tangents;
}

function pathForSegment(segment, curve) {
  if (!segment.length) return '';
  if (curve === 'step') {
    return segment
      .map((point, index) => {
        if (index === 0) return `M${point.x},${point.y}`;
        const prev = segment[index - 1];
        return `L${point.x},${prev.y} L${point.x},${point.y}`;
      })
      .join(' ');
  }
  if (curve === 'monotone') {
    const tangents = monotoneTangents(segment);
    const parts = [`M${segment[0].x},${segment[0].y}`];
    for (let i = 1; i < segment.length; i += 1) {
      const prev = segment[i - 1];
      const point = segment[i];
      const dx = point.x - prev.x;
      const c1x = prev.x + dx / 3;
      const c1y = prev.y + (tangents[i - 1] * dx) / 3;
      const c2x = point.x - dx / 3;
      const c2y = point.y - (tangents[i] * dx) / 3;
      parts.push(`C${c1x},${c1y} ${c2x},${c2y} ${point.x},${point.y}`);
    }
    return parts.join(' ');
  }
  // 'linear' — byte-identical to the 1.x path string.
  return segment.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x},${point.y}`).join(' ');
}

/**
 * Line path with optional curve smoothing. `curve`: `'linear'` (1.x default,
 * byte-identical) | `'step'` (horizontal-then-vertical segments) |
 * `'monotone'` (Fritsch–Carlson monotone cubic, no overshoot). `connectNulls`
 * (default true = 1.x bridge behavior); pass `false` to split the path into
 * subpaths at null-y points.
 */
export function linePath(points, curve = 'linear', connectNulls = true) {
  const segments = segmentPoints(points, connectNulls);
  return segments
    .map((segment) => pathForSegment(segment, curve))
    .filter(Boolean)
    .join(' ');
}

/**
 * Area path closed to `baselineY`. Same curve/connectNulls semantics as
 * `linePath`; with `connectNulls: false` each contiguous segment closes into
 * its own sub-area.
 */
export function areaPath(points, baselineY, curve = 'linear', connectNulls = true) {
  if (!isFiniteNumber(baselineY)) return '';
  const segments = segmentPoints(points, connectNulls);
  return segments
    .map((segment) => {
      if (!segment.length) return '';
      const line = pathForSegment(segment, curve);
      const last = segment[segment.length - 1];
      const first = segment[0];
      return `${line} L${last.x},${baselineY} L${first.x},${baselineY} Z`;
    })
    .filter(Boolean)
    .join(' ');
}

/**
 * Stacked area path between an upper point list and its (cumulative) lower
 * point list. Both lists share x positions.
 */
export function stackedAreaPath(upperPoints, lowerPoints, curve = 'linear') {
  const upper = finitePoints(upperPoints);
  const lower = finitePoints(lowerPoints);
  if (!upper.length || !lower.length) return '';
  const top = pathForSegment(upper, curve);
  const bottomReversed = lower.slice().reverse();
  const bottom = bottomReversed
    .map((point, index) => `${index === 0 ? 'L' : 'L'}${point.x},${point.y}`)
    .join(' ');
  return `${top} ${bottom} Z`;
}

export function polarPoint(cx, cy, radius, angle) {
  return {
    x: cx + radius * Math.cos(angle),
    y: cy + radius * Math.sin(angle),
  };
}

export function arcPath(cx, cy, outerRadius, innerRadius, startAngle, endAngle) {
  if (!isFiniteNumber(outerRadius) || outerRadius <= 0 || endAngle <= startAngle) return '';

  const safeEnd = endAngle - startAngle >= TAU ? startAngle + TAU - ARC_EPSILON : endAngle;
  const largeArc = safeEnd - startAngle > Math.PI ? 1 : 0;
  const outerStart = polarPoint(cx, cy, outerRadius, startAngle);
  const outerEnd = polarPoint(cx, cy, outerRadius, safeEnd);
  const inner = Math.max(0, Number(innerRadius) || 0);

  if (inner <= 0) {
    return [
      `M${cx},${cy}`,
      `L${outerStart.x},${outerStart.y}`,
      `A${outerRadius},${outerRadius} 0 ${largeArc} 1 ${outerEnd.x},${outerEnd.y}`,
      'Z',
    ].join(' ');
  }

  const innerEnd = polarPoint(cx, cy, inner, safeEnd);
  const innerStart = polarPoint(cx, cy, inner, startAngle);
  return [
    `M${outerStart.x},${outerStart.y}`,
    `A${outerRadius},${outerRadius} 0 ${largeArc} 1 ${outerEnd.x},${outerEnd.y}`,
    `L${innerEnd.x},${innerEnd.y}`,
    `A${inner},${inner} 0 ${largeArc} 0 ${innerStart.x},${innerStart.y}`,
    'Z',
  ].join(' ');
}

export { TAU, ARC_EPSILON };
