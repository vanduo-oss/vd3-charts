// Stacked bar/area layout computation (v2 capabilities). Pure (no DOM).
//
// `stack` option on bar/area charts:
//   - `true`            → all series stack into a single group per category
//   - `'percent'`       → same, but normalized so each category totals 1 (100%)
//   - string | function → a group key; series sharing a key stack together,
//                         different keys sit side-by-side within the band
//
// Absent `stack` keeps the 1.x grouped/overlapping behavior (handled by the
// renderers, not here).

import { isFiniteNumber } from './util.js';

/** Resolve the stack group key for a series. */
export function stackKeyOf(stack, series, seriesIndex) {
  if (typeof stack === 'function') return String(stack(series, seriesIndex));
  if (typeof stack === 'string') return String(series?.[stack] ?? series?.name ?? '__all__');
  return '__all__';
}

export function isPercentStack(stack) {
  return stack === 'percent' || stack === 'percentage' || stack === '100%';
}

/**
 * Compute stacked segments for one axis group.
 *
 * @param {Array} seriesList  visible series (`{ name, seriesIndex, rows: [{ x, y }] }`)
 * @param {string[]} categories  band categories (x values, stringified)
 * @param {true | 'percent' | string | Function} stack
 * @returns {{
 *   groups: string[],                       group keys in first-seen order
 *   segments: Map<string, Map<number, { base: number, value: number }>>,
 *     // category -> seriesIndex -> { base, value } (value normalized in percent mode)
 *   domain: [number, number],               stacked domain (sums; [0, 1]-ish for percent)
 * }}
 */
export function computeStack(seriesList, categories, stack) {
  const percent = isPercentStack(stack);
  const groups = [];
  const groupOf = new Map();
  seriesList.forEach((series, index) => {
    const key = stackKeyOf(stack, series, series.seriesIndex ?? index);
    if (!groupOf.has(series.seriesIndex ?? index)) groupOf.set(series.seriesIndex ?? index, key);
    if (!groups.includes(key)) groups.push(key);
  });

  const byCatSeries = new Map();
  categories.forEach((cat) => byCatSeries.set(cat, new Map()));
  seriesList.forEach((series) => {
    series.rows.forEach((row) => {
      const cat = String(row.x);
      if (!byCatSeries.has(cat)) byCatSeries.set(cat, new Map());
      byCatSeries.get(cat).set(series.seriesIndex, row.y);
    });
  });

  const segments = new Map();
  let maxTop = -Infinity;
  let minBottom = Infinity;
  categories.forEach((cat) => {
    const values = byCatSeries.get(cat) || new Map();
    let posBase = 0;
    let negBase = 0;
    const catSegments = new Map();
    if (percent) {
      const totalPos = seriesList.reduce((sum, s) => {
        const v = values.get(s.seriesIndex);
        return sum + (isFiniteNumber(v) && v > 0 ? v : 0);
      }, 0);
      const totalNeg = seriesList.reduce((sum, s) => {
        const v = values.get(s.seriesIndex);
        return sum + (isFiniteNumber(v) && v < 0 ? v : 0);
      }, 0);
      seriesList.forEach((series) => {
        const v = values.get(series.seriesIndex);
        if (!isFiniteNumber(v)) return;
        const norm = v >= 0 ? (totalPos > 0 ? v / totalPos : 0) : totalNeg < 0 ? v / -totalNeg : 0;
        const base = v >= 0 ? posBase : negBase;
        if (v >= 0) posBase += norm;
        else negBase += norm;
        catSegments.set(series.seriesIndex, { base, value: norm });
      });
    } else {
      seriesList.forEach((series) => {
        const v = values.get(series.seriesIndex);
        if (!isFiniteNumber(v)) return;
        const base = v >= 0 ? posBase : negBase;
        if (v >= 0) posBase += v;
        else negBase += v;
        catSegments.set(series.seriesIndex, { base, value: v });
      });
    }
    segments.set(cat, catSegments);
    if (posBase > maxTop) maxTop = posBase;
    if (negBase < minBottom) minBottom = negBase;
  });

  if (!Number.isFinite(maxTop)) maxTop = 0;
  if (!Number.isFinite(minBottom)) minBottom = 0;
  return { groups, segments, domain: [Math.min(0, minBottom), Math.max(0, maxTop)] };
}
