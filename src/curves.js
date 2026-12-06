// (split from core.js — see git history for the original single-file layout)
// SVG path builders for lines, areas, and arcs. Pure (no DOM).

import { isFiniteNumber } from './util.js';

const TAU = Math.PI * 2;
const ARC_EPSILON = 0.0001;

export function linePath(points) {
  const clean = points.filter((point) => isFiniteNumber(point.x) && isFiniteNumber(point.y));
  if (!clean.length) return '';
  return clean.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x},${point.y}`).join(' ');
}

export function areaPath(points, baselineY) {
  const clean = points.filter((point) => isFiniteNumber(point.x) && isFiniteNumber(point.y));
  if (!clean.length || !isFiniteNumber(baselineY)) return '';
  const line = linePath(clean);
  const last = clean[clean.length - 1];
  const first = clean[0];
  return `${line} L${last.x},${baselineY} L${first.x},${baselineY} Z`;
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
